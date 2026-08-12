import { describe, it, expect, vi } from "vitest";
import { upsertReferenceAsset, findCompetitorReferenceIds, deleteReferenceAsset } from "../referenceAsset";

// Minimal Supabase double: records what each table call was asked to do.
function sb({ existing = null, insertResult = { data: { id: "new-asset" }, error: null }, selectRows = null, selectError = null } = {}) {
  const calls = { inserted: null, deleted: null, inIds: null, likePattern: null };
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    like(_col, pattern) { calls.likePattern = pattern; return api; },
    in(_col, ids) { calls.inIds = ids; return Promise.resolve({ data: selectRows || [], error: selectError }); },
    maybeSingle() { return Promise.resolve({ data: existing, error: null }); },
    insert(row) { calls.inserted = row; return { select: () => ({ single: () => Promise.resolve(insertResult) }) }; },
    delete() { calls.deleted = true; return api; },
  };
  return { api, calls };
}

describe("upsertReferenceAsset", () => {
  const args = {
    storagePath: "user-1/competitor/34796048043343012.jpg",
    mimeType: "image/jpeg",
    byteSize: 95321,
    pageName: "K9 Ballistics Dog Beds",
    searchTerm: "dog beds",
    sourceUrl: "https://scontent.fbcdn.net/x.jpg",
  };

  // The marker is WHERE it lives. A new asset_category fails a CHECK constraint
  // that allows only logo/product/screenshot/hero/lifestyle/general.
  it("stores it under the competitor path, which is what the exclusion reads", async () => {
    const { api, calls } = sb();
    await upsertReferenceAsset(api, "user-1", args);
    expect(calls.inserted.storage_path).toContain("/competitor/");
    expect(calls.inserted.asset_category).toBe("general");
  });

  it("names the file after the brand, so `#` reads as the brand not a Meta id", async () => {
    const { api, calls } = sb();
    await upsertReferenceAsset(api, "user-1", args);
    expect(calls.inserted.file_name).toMatch(/^k9-ballistics-dog-beds-/);
    expect(calls.inserted.file_name).toMatch(/\.jpg$/);
  });

  // Two ads from the same brand must not collide into one `#` token.
  it("suffixes the name so two ads from one brand stay distinct", async () => {
    const a = sb(); const b = sb();
    await upsertReferenceAsset(a.api, "user-1", args);
    await upsertReferenceAsset(b.api, "user-1", { ...args, storagePath: "user-1/competitor/99998888777.jpg" });
    expect(a.calls.inserted.file_name).not.toBe(b.calls.inserted.file_name);
  });

  it("fills the NOT NULL columns from what the store already measured", async () => {
    const { api, calls } = sb();
    await upsertReferenceAsset(api, "user-1", args);
    expect(calls.inserted.mime_type).toBe("image/jpeg");
    expect(calls.inserted.file_size).toBe(95321);
    expect(calls.inserted.file_type).toBe("image");
  });

  // Re-saving overwrites the same storage object, so it must not mint a 2nd row.
  it("is idempotent on storage_path", async () => {
    const { api, calls } = sb({ existing: { id: "already-there" } });
    const out = await upsertReferenceAsset(api, "user-1", args);
    expect(out).toEqual({ id: "already-there" });
    expect(calls.inserted).toBeNull();
  });

  it("returns null instead of throwing when there is nothing to mirror", async () => {
    const { api } = sb();
    expect(await upsertReferenceAsset(api, "user-1", { ...args, storagePath: null })).toBeNull();
    expect(await upsertReferenceAsset(api, null, args)).toBeNull();
  });

  it("survives an insert failure — a save is not lost over a mirror", async () => {
    const { api } = sb({ insertResult: { data: null, error: { message: "boom" } } });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await upsertReferenceAsset(api, "user-1", args)).toBeNull();
    spy.mockRestore();
  });
});

describe("findCompetitorReferenceIds", () => {
  it("names the ids that are competitor creative", async () => {
    const { api, calls } = sb({ selectRows: [{ id: "comp-1" }] });
    expect(await findCompetitorReferenceIds(api, "user-1", ["own-1", "comp-1"])).toEqual(["comp-1"]);
    expect(calls.inIds).toEqual(["own-1", "comp-1"]);
    // Scoped to THIS user's competitor folder, so one user's saves can never
    // mask another's assets.
    expect(calls.likePattern).toBe("user-1/competitor/%");
  });

  it("returns empty when everything is the owner's own", async () => {
    const { api } = sb({ selectRows: [] });
    expect(await findCompetitorReferenceIds(api, "user-1", ["own-1"])).toEqual([]);
  });

  it("skips the query entirely when there is nothing to check", async () => {
    const { api, calls } = sb();
    expect(await findCompetitorReferenceIds(api, "user-1", [])).toEqual([]);
    expect(await findCompetitorReferenceIds(api, "user-1", [null, undefined])).toEqual([]);
    expect(calls.inIds).toBeNull();
  });

  // ⚠️ A broken check must not become a green light for the thing it guards.
  it("FAILS CLOSED — a query error treats every id as unsafe", async () => {
    const { api } = sb({ selectError: { message: "db down" } });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await findCompetitorReferenceIds(api, "user-1", ["a", "b"])).toEqual(["a", "b"]);
    spy.mockRestore();
  });

  it("dedupes before querying", async () => {
    const { api, calls } = sb({ selectRows: [] });
    await findCompetitorReferenceIds(api, "user-1", ["a", "a", "b"]);
    expect(calls.inIds).toEqual(["a", "b"]);
  });
});

describe("deleteReferenceAsset", () => {
  it("removes the mirrored row on unsave", async () => {
    const { api, calls } = sb();
    await deleteReferenceAsset(api, "user-1", "user-1/competitor/x.jpg");
    expect(calls.deleted).toBe(true);
  });

  it("does nothing without a path", async () => {
    const { api, calls } = sb();
    await deleteReferenceAsset(api, "user-1", null);
    expect(calls.deleted).toBeNull();
  });
});
