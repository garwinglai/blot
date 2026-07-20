import { describe, it, expect, vi } from "vitest";
import { resolveAssetUrls, resolveAssetMedia } from "../resolveAssetUrls";

// Bucket-tracking stub: records which bucket each path was signed against, so
// the video/image split is asserted rather than assumed.
function makeBucketAwareSupabase(rows) {
  const calls = [];
  return {
    calls,
    from: () => ({
      select: () => ({ eq: () => ({ in: async () => ({ data: rows, error: null }) }) }),
    }),
    storage: {
      from: (bucket) => ({
        createSignedUrls: async (paths) => {
          calls.push({ bucket, paths });
          return {
            data: paths.map((p) => ({ signedUrl: `https://signed/${bucket}/${p}`, error: null })),
            error: null,
          };
        },
      }),
    },
  };
}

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

describe("resolveAssetMedia — bucket split + media type", () => {
  it("signs videos against the `videos` bucket and images against `assets`", async () => {
    // The regression: both used to be signed against `assets`, so a video's
    // path failed to sign, resolved to no url, and its ad silently vanished
    // from the Meta push with no error surfaced to the user.
    const sb = makeBucketAwareSupabase([
      { id: "img", storage_path: "u/one.jpg", mime_type: "image/jpeg", file_type: "image" },
      { id: "vid", storage_path: "u/reel.mp4", mime_type: "video/mp4", file_type: "video" },
    ]);
    const out = await resolveAssetMedia(sb, "u", ["img", "vid"]);

    expect(out.img.url).toBe("https://signed/assets/u/one.jpg");
    expect(out.vid.url).toBe("https://signed/videos/u/reel.mp4");
    expect(out.img.isVideo).toBe(false);
    expect(out.vid.isVideo).toBe(true);

    const byBucket = Object.fromEntries(sb.calls.map((c) => [c.bucket, c.paths]));
    expect(byBucket.assets).toEqual(["u/one.jpg"]);
    expect(byBucket.videos).toEqual(["u/reel.mp4"]);
  });

  it("treats a video/* mime as video even when file_type is missing", async () => {
    const sb = makeBucketAwareSupabase([
      { id: "vid", storage_path: "u/clip.mov", mime_type: "video/quicktime", file_type: null },
    ]);
    const out = await resolveAssetMedia(sb, "u", ["vid"]);
    expect(out.vid.isVideo).toBe(true);
    expect(sb.calls[0].bucket).toBe("videos");
  });

  it("resolveAssetUrls stays a plain id→url view over it", async () => {
    const sb = makeBucketAwareSupabase([
      { id: "img", storage_path: "u/one.jpg", mime_type: "image/jpeg", file_type: "image" },
    ]);
    expect(await resolveAssetUrls(sb, "u", ["img"])).toEqual({
      img: "https://signed/assets/u/one.jpg",
    });
  });
});
