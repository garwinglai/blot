import { describe, expect, it } from "vitest";
import { deriveFindings } from "../researchFindings";

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

const brand = (id, page_name) => ({ id, page_name, status: "kept" });
const ad = (brand_id, over = {}) => ({
  brand_id,
  media_type: "image",
  started_on: daysAgo(200),
  angle: "Entertainment",
  hook: "Bold claim",
  offer: null,
  offer_kinds: [],
  ...over,
});

const set = (n, over = {}) => Array.from({ length: n }, () => ad("b1", over));
const find = (rows, kind) => rows.filter((f) => f.kind === kind);

describe("deriveFindings", () => {
  it("says nothing about an empty set", () => {
    expect(deriveFindings([], [])).toEqual([]);
    expect(deriveFindings([brand("b1", "A")], [])).toEqual([]);
  });

  it("marks every derived finding as counted, with its arithmetic", () => {
    const rows = deriveFindings([brand("b1", "A")], set(6));
    expect(rows.length).toBeGreaterThan(0);
    for (const f of rows) {
      expect(f.evidence_kind).toBe("counted");
      // The check constraint refuses a counted finding with no numbers.
      expect(f.numerator).not.toBeNull();
      expect(f.denominator).not.toBeNull();
    }
  });

  describe("format", () => {
    it("names the formats nobody runs", () => {
      const [f] = find(deriveFindings([brand("b1", "A")], set(6)), "format_gap");
      expect(f.label).toBe("No video or carousels");
      expect(f.denominator).toBe(6);
      expect(f.numerator).toBe(0);
    });

    // "Nobody runs video" off three ads is a coincidence with a headline.
    it("stays quiet when the set is too small to mean anything", () => {
      expect(find(deriveFindings([brand("b1", "A")], set(3)), "format_gap")).toEqual([]);
    });

    it("stays quiet when the category is genuinely mixed", () => {
      const ads = [
        ...set(2), ...set(2, { media_type: "video" }), ...set(2, { media_type: "carousel" }),
      ];
      expect(find(deriveFindings([brand("b1", "A")], ads), "format_gap")).toEqual([]);
    });
  });

  describe("offers", () => {
    /**
     * ⚠️ THE MEASURED CASE. 21 live ads across three rivals, not one stating a
     * deal, and the old report rendered it as an empty section.
     */
    it("reports a category that sells on no terms at all", () => {
      const [f] = find(deriveFindings([brand("b1", "A")], set(6)), "offer_gap");
      expect(f.label).toBe("Nobody sells on terms");
      expect(f.numerator).toBe(0);
    });

    /**
     * ⚠️ THE LABEL TAKES THE BARE NOUN AND THE SENTENCE TAKES THE ARTICLE. One
     * map for both rendered "No a guarantee, a deadline, free shipping or a
     * bundle" on the first end-to-end render, which is the kind of thing a
     * reader reads as carelessness about everything else on the page.
     */
    it("names only the rungs of the ladder that are empty, in plain English", () => {
      const ads = [...set(4), ...set(2, { offer_kinds: ["discount", "price"] })];
      const [f] = find(deriveFindings([brand("b1", "A")], ads), "offer_gap");
      expect(f.label).toBe("No guarantee, deadline, free shipping or bundle");
      expect(f.label).not.toMatch(/No a |, a /);
      expect(f.numerator).toBe(2);
      expect(f.denominator).toBe(6);
    });

    it("says nothing when every rung is contested", () => {
      const ads = set(6, {
        offer_kinds: ["discount", "price", "guarantee", "deadline", "free_shipping", "bundle"],
      });
      expect(find(deriveFindings([brand("b1", "A")], ads), "offer_gap")).toEqual([]);
    });

    /**
     * ⚠️ ONLY THE TAGGED ADS COUNT. Tagging is paid for per ad and only the
     * displayed slice gets it, so reading a null label off an untagged library
     * ad as "states no offer" would invent the finding.
     */
    it("counts offers over tagged ads only, never the untagged library", () => {
      const ads = [
        ...set(3, { offer_kinds: ["discount", "price", "guarantee", "deadline", "free_shipping", "bundle"] }),
        // Library ads: dates and formats, no labels.
        ...set(20, { angle: null, hook: null, offer: null, offer_kinds: [] }),
      ];
      expect(find(deriveFindings([brand("b1", "A")], ads), "offer_gap")).toEqual([]);
    });
  });

  describe("angles", () => {
    it("reports what most of the set has converged on", () => {
      const rows = deriveFindings(
        [brand("b1", "A"), brand("b2", "B")],
        [ad("b1"), ad("b1"), ad("b2"), ad("b2")],
      );
      const [f] = find(rows, "angle_crowded");
      expect(f.label).toBe("Entertainment");
      expect(f.numerator).toBe(2);
      expect(f.denominator).toBe(2);
    });

    /**
     * ⚠️ THREE RIVALS, NOT TWO. With two rivals running one angle each, BOTH are
     * single-rival angles and neither is crowded — true, and useless. The split
     * only says something once a majority can exist.
     */
    it("separates what the set converged on from what one rival is alone on", () => {
      const rows = deriveFindings(
        [brand("b1", "A"), brand("b2", "B"), brand("b3", "C")],
        [
          ad("b1"), ad("b1"),
          ad("b2"), ad("b2"),
          ad("b3", { angle: "Safety" }), ad("b3", { angle: "Safety" }),
        ],
      );
      expect(find(rows, "angle_crowded").map((f) => f.label)).toEqual(["Entertainment"]);
      expect(find(rows, "angle_single").map((f) => f.label)).toEqual(["Safety"]);
      expect(find(rows, "angle_crowded")[0].numerator).toBe(2);
      expect(find(rows, "angle_crowded")[0].denominator).toBe(3);
    });
  });

  describe("cadence", () => {
    it("counts what the set has launched in the last quarter", () => {
      const ads = [...set(3), ...set(2, { started_on: daysAgo(10) })];
      const [f] = find(deriveFindings([brand("b1", "A")], ads), "cadence");
      expect(f.label).toBe("2 new ads in 90 days");
      expect(f.numerator).toBe(2);
      expect(f.denominator).toBe(5);
    });

    it("says so when the whole set is running old creative", () => {
      const [f] = find(deriveFindings([brand("b1", "A")], set(5)), "cadence");
      expect(f.label).toBe("No new ads in 90 days");
      expect(f.numerator).toBe(0);
    });

    it("counts an ad launched today", () => {
      const [f] = find(deriveFindings([brand("b1", "A")], set(4, { started_on: today })), "cadence");
      expect(f.numerator).toBe(4);
    });
  });

  describe("sample", () => {
    it("says how thin the set behind every other count is", () => {
      const rows = deriveFindings([brand("b1", "A")], set(5), { candidatesFound: 12 });
      const [f] = find(rows, "sample_limit");
      expect(f.label).toBe("1 of 12 advertisers");
      expect(f.detail).toContain("One strong new entrant");
    });

    it("stays quiet when the candidate count was never recorded", () => {
      expect(find(deriveFindings([brand("b1", "A")], set(5)), "sample_limit")).toEqual([]);
    });
  });

  it("leaves discarded brands out of every denominator", () => {
    const rows = deriveFindings(
      [brand("b1", "A"), { id: "b9", page_name: "Alibaba", status: "discarded" }],
      [ad("b1"), ad("b1")],
      { candidatesFound: 10 },
    );
    expect(find(rows, "sample_limit")[0].numerator).toBe(1);
  });

  it("numbers its findings in order, so a report can render them", () => {
    const rows = deriveFindings([brand("b1", "A")], set(6), { candidatesFound: 9 });
    expect(rows.map((f) => f.position)).toEqual(rows.map((_, i) => i));
  });
});
