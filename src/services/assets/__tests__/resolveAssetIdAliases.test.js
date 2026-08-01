import { describe, it, expect, vi } from "vitest";
import { resolveAssetIdAliases } from "../resolveAssetUrls";

const UUID_A = "b486cf99-f8b7-42a7-b082-be730606fbc4";
const UUID_B = "c682afe7-f450-44ee-a3cd-b1d7d49161e7";

// Minimal supabase mock: from().select().eq().in() resolves to { data }.
function mockSupabase(rows) {
  const q = {
    select: () => q,
    eq: () => q,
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

  it("passes a valid UUID through unchanged without a DB lookup", async () => {
    const supabase = mockSupabase([]);
    const out = await resolveAssetIdAliases(supabase, "u1", [UUID_B]);
    expect(out[UUID_B]).toBe(UUID_B);
    // All ids were UUIDs → no filename query needed.
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it("handles a mix of UUID + filename", async () => {
    const supabase = mockSupabase([{ id: UUID_A, file_name: "reel.mp4" }]);
    const out = await resolveAssetIdAliases(supabase, "u1", [UUID_B, "reel.mp4"]);
    expect(out).toEqual({ [UUID_B]: UUID_B, "reel.mp4": UUID_A });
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
