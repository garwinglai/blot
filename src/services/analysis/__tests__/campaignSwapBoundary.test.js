import { describe, it, expect } from "vitest";
import { campaignSwapMarker, buildCampaignSwapBoundary } from "../campaignSwapBoundary";

describe("campaignSwapMarker", () => {
  it("names both campaigns and hard-scopes 'this campaign' to the new one", () => {
    const m = campaignSwapMarker('"Glow Serum"', '"Lead Gen Q3"');
    expect(m).toContain("CAMPAIGN SWITCH");
    expect(m).toContain("the conversation above was about \"Glow Serum\"");
    expect(m).toContain("switched to \"Lead Gen Q3\"");
    // The anti-drift instruction must be explicit.
    expect(m).toContain("Do NOT carry numbers, ad names, or findings from \"Glow Serum\"");
    expect(m).toContain('they mean "Lead Gen Q3"');
  });

  it("falls back to a neutral label when the prior campaign has no name", () => {
    const m = campaignSwapMarker(null, '"New Campaign"');
    expect(m).toContain("the conversation above was about a different campaign");
    expect(m).toContain("switched to \"New Campaign\"");
  });
});

describe("buildCampaignSwapBoundary", () => {
  // Minimal supabase stub: from().select().eq().maybeSingle() → { data }
  const stub = (nameById) => ({
    from() { return this; },
    select() { return this; },
    eq(_col, id) { this._id = id; return this; },
    maybeSingle() { return Promise.resolve({ data: nameById[this._id] ? { name: nameById[this._id] } : null }); },
  });

  it("resolves both names into the marker", async () => {
    const s = stub({ a1: "Old Serum", b2: "New Serum" });
    const out = await buildCampaignSwapBoundary(s, "a1", "b2");
    expect(out).toContain('about "Old Serum"');
    expect(out).toContain('switched to "New Serum"');
  });

  it("returns empty string when the NEW campaign can't be named (no vague marker)", async () => {
    const s = stub({ a1: "Old Serum" }); // b2 unknown
    const out = await buildCampaignSwapBoundary(s, "a1", "b2");
    expect(out).toBe("");
  });

  it("still emits a marker when only the prior name is missing", async () => {
    const s = stub({ b2: "New Serum" }); // a1 unknown
    const out = await buildCampaignSwapBoundary(s, "a1", "b2");
    expect(out).toContain("a different campaign");
    expect(out).toContain('switched to "New Serum"');
  });
});
