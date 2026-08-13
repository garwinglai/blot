import { describe, it, expect, vi } from "vitest";
import { resolveAssetIdAliases } from "../resolveAssetUrls";

const UUID_A = "b486cf99-f8b7-42a7-b082-be730606fbc4";
const UUID_B = "c682afe7-f450-44ee-a3cd-b1d7d49161e7";

// Minimal supabase mock. Two terminal shapes are awaited by the resolver:
// .in() (id / file_name batch lookups) and .like().limit() (storage-path
// recovery). `rows` answers the batch queries; `pathRows` answers the recovery.
function mockSupabase(rows, pathRows = []) {
  const q = {
    select: () => q,
    eq: () => q,
    like: () => q,
    limit: () => Promise.resolve({ data: pathRows }),
    in: () => Promise.resolve({ data: rows }),
  };
  return { from: vi.fn(() => q) };
}

describe("resolveAssetIdAliases", () => {
  it("resolves a #mention filename to its asset UUID", async () => {
    const supabase = mockSupabase([{ id: UUID_A, file_name: "reel_1780430010165.mp4" }]);
    const out = await resolveAssetIdAliases(supabase, "u1", ["reel_1780430010165.mp4"]);
    expect(out).toEqual({ "reel_1780430010165.mp4": UUID_A });
  });

  it("passes a UUID through when a row with that id exists", async () => {
    const supabase = mockSupabase([{ id: UUID_B }]);
    const out = await resolveAssetIdAliases(supabase, "u1", [UUID_B]);
    expect(out[UUID_B]).toBe(UUID_B);
  });

  // The 2026-08-13 bug: the model lifted the randomUUID out of a signed URL's
  // filename. It is well-formed and belongs to no row, and the old code declared
  // it resolved. It must NOT pass through on shape alone.
  it("omits a well-formed UUID that names no row and no storage path", async () => {
    const supabase = mockSupabase([], []);
    const out = await resolveAssetIdAliases(supabase, "u1", [UUID_B]);
    expect(out).toEqual({});
  });

  it("recovers a URL-derived UUID from the storage path that contains it", async () => {
    // No row has id UUID_B, but UUID_A's object is stored at ..._<UUID_B>.png.
    const supabase = mockSupabase([], [{ id: UUID_A }]);
    const out = await resolveAssetIdAliases(supabase, "u1", [UUID_B]);
    expect(out).toEqual({ [UUID_B]: UUID_A });
  });

  it("handles a mix of UUID + filename", async () => {
    const supabase = mockSupabase([{ id: UUID_B, file_name: "reel.mp4" }]);
    // Both batch queries see the same mocked rows, so UUID_B resolves by id and
    // "reel.mp4" resolves by name.
    const out = await resolveAssetIdAliases(supabase, "u1", [UUID_B, "reel.mp4"]);
    expect(out).toEqual({ [UUID_B]: UUID_B, "reel.mp4": UUID_B });
  });

  it("omits a filename that matches no asset", async () => {
    const supabase = mockSupabase([]);
    const out = await resolveAssetIdAliases(supabase, "u1", ["missing.mp4"]);
    expect(out).toEqual({});
  });

  it("returns empty for no ids", async () => {
    const supabase = mockSupabase([]);
    expect(await resolveAssetIdAliases(supabase, "u1", [])).toEqual({});
    expect(await resolveAssetIdAliases(supabase, "u1", null)).toEqual({});
  });
});
