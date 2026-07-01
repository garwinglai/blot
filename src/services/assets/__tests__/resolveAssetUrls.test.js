import { describe, it, expect, vi } from "vitest";
import { resolveAssetUrls } from "../resolveAssetUrls";

// Builds a minimal supabase stub: a `.from("assets").select().eq().in()` query
// that returns `rows`, plus a storage client whose createSignedUrls echoes a
// signed URL per path (order-preserving, like the real API).
function makeSupabase(rows, { signError = null, perPathError = false } = {}) {
  const createSignedUrls = vi.fn(async (paths) => {
    if (signError) return { data: null, error: { message: signError } };
    return {
      data: paths.map((p) => ({
        signedUrl: `https://signed.example/${p}?token=abc`,
        error: perPathError ? { message: "boom" } : null,
      })),
      error: null,
    };
  });
  return {
    createSignedUrls,
    from: () => ({
      select: () => ({
        eq: () => ({
          in: async () => ({ data: rows, error: null }),
        }),
      }),
    }),
    storage: { from: () => ({ createSignedUrls }) },
  };
}

describe("resolveAssetUrls", () => {
  it("returns SIGNED urls (private bucket) keyed by asset id", async () => {
    const sb = makeSupabase([
      { id: "a1", storage_path: "u/one.jpg" },
      { id: "a2", storage_path: "u/two.jpg" },
    ]);
    const out = await resolveAssetUrls(sb, "user-1", ["a1", "a2"]);
    expect(out).toEqual({
      a1: "https://signed.example/u/one.jpg?token=abc",
      a2: "https://signed.example/u/two.jpg?token=abc",
    });
    // Guard the regression: getPublicUrl on the private bucket 404s ("Bucket
    // not found"), so the URL must be a signed one, never /object/public/.
    expect(out.a1).not.toContain("/object/public/");
    expect(sb.createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it("returns {} for empty / non-string ids without hitting storage", async () => {
    const sb = makeSupabase([]);
    expect(await resolveAssetUrls(sb, "u", [])).toEqual({});
    expect(await resolveAssetUrls(sb, "u", [null, 42, ""])).toEqual({});
    expect(sb.createSignedUrls).not.toHaveBeenCalled();
  });

  it("skips rows with no storage_path", async () => {
    const sb = makeSupabase([
      { id: "a1", storage_path: "u/one.jpg" },
      { id: "a2", storage_path: null },
    ]);
    const out = await resolveAssetUrls(sb, "u", ["a1", "a2"]);
    expect(Object.keys(out)).toEqual(["a1"]);
  });

  it("fails closed when createSignedUrls errors", async () => {
    const sb = makeSupabase([{ id: "a1", storage_path: "u/one.jpg" }], {
      signError: "denied",
    });
    expect(await resolveAssetUrls(sb, "u", ["a1"])).toEqual({});
  });

  it("drops individual paths that failed to sign", async () => {
    const sb = makeSupabase([{ id: "a1", storage_path: "u/one.jpg" }], {
      perPathError: true,
    });
    expect(await resolveAssetUrls(sb, "u", ["a1"])).toEqual({});
  });
});
