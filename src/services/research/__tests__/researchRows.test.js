import { describe, expect, it } from "vitest";
import { adRow, rowsFromResearch } from "../researchRows";
import { researchFromRows } from "../researchPayload";

const RUN = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";

let n = 0;
const newId = () => `brand-${(n += 1)}`;
const rows = (research) => {
  n = 0;
  return rowsFromResearch({ runId: RUN, userId: USER, research, newId });
};

const ad = (over = {}) => ({
  id: "ad1",
  ad_delivery_start_time: "2025-05-04T07:00:00.000Z",
  media_type: "image",
  ad_creative_bodies: ["Atlanta's Best Carnival Rides"],
  ad_creative_link_titles: ["Book now"],
  publisher_platforms: ["FACEBOOK", "INSTAGRAM"],
  link_domain: "JUMPTASTIC.COM",
  ...over,
});

const research = (over = {}) => ({
  keywords: ["Atlanta bounce house rentals", "Atlanta event styling"],
  brands: [{
    page_id: "p1",
    page_name: "Jumptastic",
    link_domain: "jumptastic.com",
    ad_count: 8,
    ads: [ad(), ad({ id: "ad2", ad_delivery_start_time: "2026-03-19T07:00:00.000Z" })],
  }],
  libraries: [{
    page_id: "p1",
    ads: [ad({ id: "ad3", ad_delivery_start_time: "2026-08-01T07:00:00.000Z" })],
  }],
  winners: [{ pattern: "Claim plus inventory list", why: "It survives", applies_to: "Do it" }],
  ...over,
});

describe("adRow", () => {
  it("keeps only the day from a start time, so a date column gets a date", () => {
    expect(adRow({ runId: RUN, brandId: "b", userId: USER, ad: ad() }).started_on)
      .toBe("2025-05-04");
  });

  it("lowercases link_domain, because the provider sends it in caps", () => {
    expect(adRow({ runId: RUN, brandId: "b", userId: USER, ad: ad() }).link_domain)
      .toBe("jumptastic.com");
  });

  // The alternative is an insert that fails and takes the run's other ads with it.
  it("returns null rather than a row the check constraints would reject", () => {
    const base = { runId: RUN, brandId: "b", userId: USER };
    expect(adRow({ ...base, ad: ad({ id: null }) })).toBeNull();
    expect(adRow({ ...base, ad: ad({ ad_delivery_start_time: "not a date" }) })).toBeNull();
  });

  it("falls back to a legal media_type instead of writing one the column rejects", () => {
    const out = adRow({
      runId: RUN, brandId: "b", userId: USER,
      ad: ad({ media_type: "DCO", creative_video_url: "https://v" }),
    });
    expect(out.media_type).toBe("video");
  });
});

describe("rowsFromResearch", () => {
  it("flags the shown ads and the library ads apart", () => {
    const out = rows(research());
    expect(out.ads).toHaveLength(3);
    expect(out.ads.filter((a) => a.displayed).map((a) => a.meta_ad_id)).toEqual(["ad1", "ad2"]);
    expect(out.ads.filter((a) => !a.displayed).map((a) => a.meta_ad_id)).toEqual(["ad3"]);
  });

  it("attaches every ad to its own brand", () => {
    const out = rows(research());
    expect(new Set(out.ads.map((a) => a.brand_id))).toEqual(new Set([out.brands[0].id]));
  });

  // (run_id, meta_ad_id) is unique, so a repeat would abort the whole batch.
  it("drops a library ad that is already on screen", () => {
    const out = rows(research({
      libraries: [{ page_id: "p1", ads: [ad({ id: "ad1" })] }],
    }));
    expect(out.ads.filter((a) => a.meta_ad_id === "ad1")).toHaveLength(1);
  });

  // (run_id, term) is unique for the same reason.
  it("drops a repeated term rather than letting the insert fail", () => {
    const out = rows(research({ keywords: ["florist", "Florist", "flower delivery"] }));
    expect(out.terms.map((t) => t.term)).toEqual(["florist", "flower delivery"]);
  });

  it("counts what it dropped instead of failing silently", () => {
    const out = rows(research({
      brands: [{ page_id: "p1", page_name: "X", ads: [ad(), ad({ id: null })] }],
      libraries: [],
    }));
    expect(out.dropped).toBe(1);
    expect(out.ads).toHaveLength(1);
  });

  it("carries winners over as read findings, never as counted ones", () => {
    const patterns = rows(research()).findings.filter((f) => f.kind === "proven_pattern");
    expect(patterns).toEqual([expect.objectContaining({
      kind: "proven_pattern",
      evidence_kind: "read",
      label: "Claim plus inventory list",
      applies_to: "Do it",
      // A read has no arithmetic to show, and the check constraint only demands
      // it of a counted one.
      numerator: null,
    })]);
  });

  /**
   * ⚠️ THE MODEL'S PATTERNS AND THE ARITHMETIC LIVE IN ONE TABLE, SEPARATED BY
   * `evidence_kind`. That is what lets campaign planning weight a count
   * differently from a judgement without re-deriving either.
   */
  it("appends the counted findings after the model's patterns", () => {
    const out = rows(research());
    const counted = out.findings.filter((f) => f.evidence_kind === "counted");
    expect(counted.length).toBeGreaterThan(0);
    expect(counted.every((f) => f.numerator !== null && f.denominator !== null)).toBe(true);
    // Positions stay contiguous across both kinds, so a report can order them.
    expect(out.findings.map((f) => f.position)).toEqual(out.findings.map((_, i) => i));
    // The read findings come first, where the report already looks for them.
    expect(out.findings[0].kind).toBe("proven_pattern");
  });

  it("counts the findings over stored rows, so denominators match the page", () => {
    const out = rowsFromResearch({
      runId: RUN, userId: USER, newId,
      research: { ...research(), candidates_found: 9 },
    });
    const sample = out.findings.find((f) => f.kind === "sample_limit");
    expect(sample.numerator).toBe(out.brands.length);
    expect(sample.denominator).toBe(9);
  });

  it("keeps offer kinds the column's check constraint would reject out of the row", () => {
    const out = rows(research({
      brands: [{
        page_id: "p1",
        page_name: "Jumptastic",
        ads: [ad({ offer_kinds: ["discount", "vibes", "proof"] })],
      }],
      libraries: [],
    }));
    expect(out.ads[0].offer_kinds).toEqual(["discount", "proof"]);
  });

  it("takes rich terms when the engine supplies them", () => {
    const out = rows(research({
      terms: [{ term: "florist", round: 2, source: "owner", ads_returned: 30 }],
    }));
    expect(out.terms[0]).toMatchObject({ round: 2, source: "owner", ads_returned: 30 });
  });

  it("records an unrecognised term source as unknown rather than writing it", () => {
    const out = rows(research({ terms: [{ term: "florist", source: "vibes" }] }));
    expect(out.terms[0].source).toBe("unknown");
  });
});

describe("researchFromRows", () => {
  const roundTrip = (input) => {
    const r = rows(input);
    return researchFromRows({
      run: { read: "One read." },
      terms: r.terms,
      brands: r.brands,
      ads: r.ads,
      findings: r.findings,
    });
  };

  it("shows only the displayed ads", () => {
    expect(roundTrip(research()).brands[0].ads.map((a) => a.id)).toEqual(["ad1", "ad2"]);
  });

  // The bug this whole schema change exists to fix.
  it("counts durability over the WHOLE library, not the five on screen", () => {
    const out = roundTrip(research());
    expect(out.brands[0].stats.ads_read).toBe(3);
    expect(out.brands[0].ad_count).toBe(8);
  });

  // Runs written before the library was stored hold only the displayed five, so
  // deriving `live` from rows would shrink every old report on read.
  it("reports live from the count the run measured, not from what we stored", () => {
    const out = roundTrip(research());
    expect(out.brands[0].stats.live).toBe(8);
    expect(out.brands[0].stats.ads_read).toBe(3);
    expect(out.market.live).toBe(8);
  });

  it("falls back to the stored count when the run recorded no library size", () => {
    const r = rows(research({ brands: [{ page_id: "p1", page_name: "J", ads: [ad()] }], libraries: [] }));
    r.brands[0].live_ad_count = null;
    const out = researchFromRows({ run: {}, brands: r.brands, ads: r.ads });
    expect(out.brands[0].stats.live).toBe(1);
  });

  it("orders ads longest-running first, which is what the panel promises", () => {
    const out = roundTrip(research({
      brands: [{
        page_id: "p1",
        page_name: "Jumptastic",
        ads: [
          ad({ id: "new", ad_delivery_start_time: "2026-08-01" }),
          ad({ id: "old", ad_delivery_start_time: "2025-01-01" }),
        ],
      }],
      libraries: [],
    }));
    expect(out.brands[0].ads.map((a) => a.id)).toEqual(["old", "new"]);
  });

  it("rebuilds keywords, the read and the winners", () => {
    const out = roundTrip(research());
    expect(out.keywords).toEqual(["Atlanta bounce house rentals", "Atlanta event styling"]);
    expect(out.read).toBe("One read.");
    expect(out.winners).toEqual([
      { pattern: "Claim plus inventory list", why: "It survives", applies_to: "Do it" },
    ]);
  });

  it("puts the copy back where the cards look for it", () => {
    const shown = roundTrip(research()).brands[0].ads[0];
    expect(shown.ad_creative_bodies).toEqual(["Atlanta's Best Carnival Rides"]);
    expect(shown.ad_creative_link_titles).toEqual(["Book now"]);
    expect(shown.page_name).toBe("Jumptastic");
  });

  it("leaves a discarded brand out of the report", () => {
    const r = rows(research());
    const out = researchFromRows({
      run: {},
      brands: [...r.brands, {
        id: "gone", page_id: "p9", page_name: "Alibaba.com",
        status: "discarded", discard_reason: "marketplace", position: 1,
      }],
      ads: r.ads,
    });
    expect(out.brands.map((b) => b.page_name)).toEqual(["Jumptastic"]);
  });

  it("survives a run with no rows at all", () => {
    const out = researchFromRows({ run: { read: null } });
    expect(out.brands).toEqual([]);
    expect(out.market).toBeNull();
    expect(out.keywords).toEqual([]);
  });
});
