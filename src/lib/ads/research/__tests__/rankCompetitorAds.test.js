import { describe, it, expect } from "vitest";
import { rankCompetitorAds } from "../rankCompetitorAds";

const ad = (id, page, { title = "", body = "", start = null, variations = null } = {}) => ({
  id,
  page_id: page,
  page_name: page,
  ad_creative_link_titles: title ? [title] : [],
  ad_creative_bodies: body ? [body] : [],
  ad_delivery_start_time: start,
  variations,
});

describe("rankCompetitorAds", () => {
  it("keeps the provider's relevance order rather than re-sorting by age", () => {
    // The old policy sorted longest-running first, which handed slot #1 to an
    // ancient off-topic ad. Relevance order must survive.
    const out = rankCompetitorAds([
      ad("relevant", "A", { title: "pee pads", start: "2026-07-01T00:00:00Z" }),
      ad("ancient", "B", { title: "generic pet supplies", start: "2019-01-01T00:00:00Z" }),
    ]);
    expect(out.map((a) => a.id)).toEqual(["relevant", "ancient"]);
  });

  it("collapses the same creative repeated by one advertiser", () => {
    const dupes = Array.from({ length: 5 }, (_, i) =>
      ad(`p${i}`, "Pawburry", { title: "Buy 3, Get 3 Free", body: "same copy" }));
    const out = rankCompetitorAds(dupes);
    expect(out).toHaveLength(1);
    expect(out[0].variations).toBe(5);
  });

  it("prefers Meta's own collation count when it is higher than what we folded", () => {
    const out = rankCompetitorAds([
      ad("a", "Brand", { title: "x", body: "y", variations: 12 }),
      ad("b", "Brand", { title: "x", body: "y", variations: 12 }),
    ]);
    expect(out[0].variations).toBe(12);
  });

  it("treats different copy from one advertiser as separate ads", () => {
    const out = rankCompetitorAds([
      ad("a", "Brand", { title: "angle one" }),
      ad("b", "Brand", { title: "angle two" }),
    ]);
    expect(out).toHaveLength(2);
  });

  it("leaves a brand run where the provider put it", () => {
    // We used to pull B forward past A's second ad to spread brands out. That
    // made our page disagree with the Ad Library for cosmetic reasons, and one
    // advertiser holding the top slots is itself the finding.
    const out = rankCompetitorAds([
      ad("a1", "A", { title: "one" }),
      ad("a2", "A", { title: "two" }),
      ad("b1", "B", { title: "three" }),
    ]);
    expect(out.map((a) => a.id)).toEqual(["a1", "a2", "b1"]);
  });

  it("emits in order when every ad is from the same brand", () => {
    const out = rankCompetitorAds([
      ad("a1", "A", { title: "one" }),
      ad("a2", "A", { title: "two" }),
      ad("a3", "A", { title: "three" }),
    ]);
    expect(out.map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
  });

  it("caps the page and tolerates empty input", () => {
    const many = Array.from({ length: 60 }, (_, i) => ad(`x${i}`, `Brand${i}`, { title: `t${i}` }));
    expect(rankCompetitorAds(many, 50)).toHaveLength(50);
    expect(rankCompetitorAds([])).toEqual([]);
    expect(rankCompetitorAds(null)).toEqual([]);
  });
});
