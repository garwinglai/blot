import { describe, it, expect, vi, beforeEach } from "vitest";
import { storeCreativeThumbnail, removeStoredThumbnail } from "../thumbnailStore";

// A fake fetch Response with just the bits the store reads.
function mockRes({ ok = true, contentType = "image/jpeg", contentLength = "1000", bytes = 64 } = {}) {
  return {
    ok,
    headers: {
      get: (h) =>
        h === "content-type" ? contentType : h === "content-length" ? contentLength : null,
    },
    arrayBuffer: async () => new ArrayBuffer(bytes),
  };
}

function makeSupabase(overrides = {}) {
  const bucket = {
    upload: vi.fn().mockResolvedValue({ error: null }),
    createSignedUrl: vi
      .fn()
      .mockResolvedValue({ data: { signedUrl: "https://proj.supabase.co/signed.jpg" }, error: null }),
    remove: vi.fn().mockResolvedValue({ error: null }),
    ...overrides,
  };
  return { client: { storage: { from: vi.fn(() => bucket) } }, bucket };
}

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue(mockRes());
});

describe("storeCreativeThumbnail", () => {
  it("fetches, uploads to a deterministic per-asset path, and returns a signed url", async () => {
    const { client, bucket } = makeSupabase();
    const out = await storeCreativeThumbnail(client, "user1", {
      key: "ABC123",
      imageUrl: "https://scontent.cdninstagram.com/x.jpg",
    });

    // mime + bytes ride along so the caller can mirror this object into an
    // `assets` row (NOT NULL mime_type/file_size) without fetching it twice.
    expect(out).toEqual({
      url: "https://proj.supabase.co/signed.jpg",
      path: "user1/competitor/ABC123.jpg",
      mime: "image/jpeg",
      bytes: expect.any(Number),
    });
    expect(bucket.upload).toHaveBeenCalledWith(
      "user1/competitor/ABC123.jpg",
      expect.any(Buffer),
      { contentType: "image/jpeg", upsert: true }, // upsert => re-save overwrites, no orphan
    );
  });

  it("uses the right extension per mime", async () => {
    global.fetch = vi.fn().mockResolvedValue(mockRes({ contentType: "image/webp" }));
    const { client } = makeSupabase();
    const out = await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" });
    expect(out.path).toBe("u/competitor/k.webp");
  });

  it("sanitizes the asset key into the storage path", async () => {
    const { client } = makeSupabase();
    const out = await storeCreativeThumbnail(client, "u", {
      key: "a/b c!@#d",
      imageUrl: "https://x.fbcdn.net/y",
    });
    expect(out.path).toBe("u/competitor/abcd.jpg");
  });

  it("returns null (no fetch) when inputs are missing", async () => {
    const { client } = makeSupabase();
    expect(await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: null })).toBe(null);
    expect(await storeCreativeThumbnail(client, "", { key: "k", imageUrl: "https://x.fbcdn.net/y" })).toBe(null);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("returns null when the source fetch fails", async () => {
    global.fetch = vi.fn().mockResolvedValue(mockRes({ ok: false }));
    const { client, bucket } = makeSupabase();
    expect(await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" })).toBe(null);
    expect(bucket.upload).not.toHaveBeenCalled();
  });

  it("rejects non-image mime types", async () => {
    global.fetch = vi.fn().mockResolvedValue(mockRes({ contentType: "text/html" }));
    const { client, bucket } = makeSupabase();
    expect(await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" })).toBe(null);
    expect(bucket.upload).not.toHaveBeenCalled();
  });

  it("rejects oversized images by content-length", async () => {
    global.fetch = vi.fn().mockResolvedValue(mockRes({ contentLength: String(20 * 1024 * 1024) }));
    const { client, bucket } = makeSupabase();
    expect(await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" })).toBe(null);
    expect(bucket.upload).not.toHaveBeenCalled();
  });

  it("returns null when the upload fails (no signing attempted)", async () => {
    const { client, bucket } = makeSupabase({ upload: vi.fn().mockResolvedValue({ error: new Error("boom") }) });
    expect(await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" })).toBe(null);
    expect(bucket.createSignedUrl).not.toHaveBeenCalled();
  });

  it("cleans up the uploaded object if signing fails", async () => {
    const { client, bucket } = makeSupabase({
      createSignedUrl: vi.fn().mockResolvedValue({ data: null, error: new Error("nope") }),
    });
    expect(await storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" })).toBe(null);
    expect(bucket.remove).toHaveBeenCalledWith(["u/competitor/k.jpg"]);
  });

  it("never throws even if fetch rejects", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network"));
    const { client } = makeSupabase();
    await expect(
      storeCreativeThumbnail(client, "u", { key: "k", imageUrl: "https://x.fbcdn.net/y" }),
    ).resolves.toBe(null);
  });
});

describe("removeStoredThumbnail", () => {
  it("removes the object at the given path", async () => {
    const { client, bucket } = makeSupabase();
    await removeStoredThumbnail(client, "u/competitor/k.jpg");
    expect(bucket.remove).toHaveBeenCalledWith(["u/competitor/k.jpg"]);
  });

  it("no-ops on a missing path", async () => {
    const { client, bucket } = makeSupabase();
    await removeStoredThumbnail(client, null);
    expect(bucket.remove).not.toHaveBeenCalled();
  });

  it("swallows storage errors (GC is best-effort)", async () => {
    const { client } = makeSupabase({ remove: vi.fn().mockRejectedValue(new Error("x")) });
    await expect(removeStoredThumbnail(client, "u/competitor/k.jpg")).resolves.toBeUndefined();
  });
});
