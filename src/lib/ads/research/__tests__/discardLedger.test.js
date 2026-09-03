import { describe, expect, it } from "vitest";
import { DISCARD_REASONS, MAX_DISCARDS, discardLedger } from "../discardLedger";

const cand = (page_name, over = {}) => ({
  page_id: `p_${page_name}`,
  page_name,
  ad_count: 3,
  ads: [{ _term: "Atlanta bounce house rentals" }],
  ...over,
});

describe("discardLedger", () => {
  it("records what was dropped and why", () => {
    const l = discardLedger();
    l.drop(cand("Alibaba"), DISCARD_REASONS.NOT_PICKED);
    expect(l.rows()).toEqual([{
      page_id: "p_Alibaba",
      page_name: "Alibaba",
      link_domain: null,
      ad_count: 3,
      found_by_term: "Atlanta bounce house rentals",
      discard_reason: "not_picked",
    }]);
  });

  it("takes the term off the candidate's pool ads, or off the brand", () => {
    const l = discardLedger();
    l.drop(cand("A", { ads: [], found_by_term: "florist" }), DISCARD_REASONS.READ);
    expect(l.rows()[0].found_by_term).toBe("florist");
  });

  it("counts a candidate's ads when no ad_count was set", () => {
    const l = discardLedger();
    l.drop(cand("A", { ad_count: undefined, ads: [{}, {}] }), DISCARD_REASONS.FUNNEL);
    expect(l.rows()[0].ad_count).toBe(2);
  });

  /**
   * ⚠️ FIRST REASON WINS. An advertiser dropped as a funnel never reached the
   * pick, so recording the later stage on top would report the funnel filter as
   * having done nothing.
   */
  it("keeps the earliest reason for an advertiser", () => {
    const l = discardLedger();
    l.drop(cand("A"), DISCARD_REASONS.FUNNEL);
    l.drop(cand("A"), DISCARD_REASONS.NOT_PICKED);
    expect(l.rows()).toHaveLength(1);
    expect(l.rows()[0].discard_reason).toBe("funnel");
  });

  it("treats one name in two casings as one advertiser", () => {
    const l = discardLedger();
    l.drop(cand("Furbo"), DISCARD_REASONS.FUNNEL);
    l.drop(cand("  furbo "), DISCARD_REASONS.READ);
    expect(l.rows()).toHaveLength(1);
  });

  it("refuses a reason the column does not allow", () => {
    const l = discardLedger();
    l.drop(cand("A"), "because I said so");
    expect(l.rows()).toEqual([]);
  });

  it("refuses a candidate with no name", () => {
    const l = discardLedger();
    l.drop({ page_id: "p1" }, DISCARD_REASONS.FUNNEL);
    l.drop(null, DISCARD_REASONS.FUNNEL);
    expect(l.rows()).toEqual([]);
  });

  describe("dropAllExcept", () => {
    it("drops everyone not in the kept list", () => {
      const l = discardLedger();
      l.dropAllExcept(
        [cand("A"), cand("B"), cand("C")],
        ["B"],
        DISCARD_REASONS.NOT_PICKED,
      );
      expect(l.rows().map((d) => d.page_name)).toEqual(["A", "C"]);
    });

    it("matches the kept list case-insensitively", () => {
      const l = discardLedger();
      l.dropAllExcept([cand("Furbo"), cand("B")], ["  FURBO"], DISCARD_REASONS.VISION);
      expect(l.rows().map((d) => d.page_name)).toEqual(["B"]);
    });

    it("drops nobody when everything was kept", () => {
      const l = discardLedger();
      l.dropAllExcept([cand("A")], ["A"], DISCARD_REASONS.READ);
      expect(l.rows()).toEqual([]);
    });
  });

  /**
   * ⚠️ BOUNDED, BECAUSE A FARMED KEYWORD RETURNS HUNDREDS. A cholesterol
   * affiliate network surfaced nineteen advertisers on one term in live probing.
   */
  it("stops recording at the cap rather than growing without limit", () => {
    const l = discardLedger();
    for (let i = 0; i < MAX_DISCARDS + 25; i += 1) {
      l.drop(cand(`brand-${i}`), DISCARD_REASONS.NOT_OFFERED);
    }
    expect(l.size).toBe(MAX_DISCARDS);
  });

  it("summarises the funnel for the log line", () => {
    const l = discardLedger();
    l.drop(cand("A"), DISCARD_REASONS.FUNNEL);
    l.drop(cand("B"), DISCARD_REASONS.NOT_PICKED);
    l.drop(cand("C"), DISCARD_REASONS.NOT_PICKED);
    expect(l.summary()).toBe("1 funnel, 2 not_picked");
  });

  it("says none rather than an empty string when nothing was dropped", () => {
    expect(discardLedger().summary()).toBe("none");
  });

  /**
   * ⚠️ TRUNCATION IS NOT REJECTION. "The model rejected 11" is a judgment
   * problem; "the model was never shown 59" is a slice width, and only the
   * second is fixed by widening the slice. Conflating them hides the fix.
   */
  it("keeps not_offered and not_picked as different facts", () => {
    expect(DISCARD_REASONS.NOT_OFFERED).not.toBe(DISCARD_REASONS.NOT_PICKED);
  });
});
