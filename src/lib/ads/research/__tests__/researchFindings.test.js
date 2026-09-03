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

/** Two rivals: the floor for any finding phrased across a set. */
const two = () => [brand("b1", "A"), brand("b2", "B")];
const three = () => [...two(), brand("b3", "C")];

/**
 * ⚠️ SPREAD ACROSS RIVALS, NOT PILED ON ONE. Every fixture here used to hand
 * `b1` all the ads, which is exactly the shape a live run produced when it kept
 * 1 advertiser of 71 — and this file asserted that "not one rival has tested the
 * rest" and "untouched by the whole set" were correct findings about one
 * company. The default fixture is a real set now, and the single-rival case gets
 * its own block below asserting silence.
 */
const set = (n, over = {}) => Array.from(
  { length: n }, (_, i) => ad(i % 2 ? "b2" : "b1", over),
);
/** The same ads, all from one advertiser. */
const solo = (n, over = {}) => Array.from({ length: n }, () => ad("b1", over));
const find = (rows, kind) => rows.filter((f) => f.kind === kind);

describe("deriveFindings", () => {
  it("says nothing about an empty set", () => {
    expect(deriveFindings([], [])).toEqual([]);
    expect(deriveFindings(two(), [])).toEqual([]);
  });

  it("marks every derived finding as counted, with its arithmetic", () => {
    const rows = deriveFindings(two(), set(6));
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
      const [f] = find(deriveFindings(two(), set(6)), "format_gap");
      expect(f.label).toBe("No video or carousels");
      expect(f.denominator).toBe(6);
      expect(f.numerator).toBe(0);
    });

    // "Nobody runs video" off three ads is a coincidence with a headline.
    it("stays quiet when the set is too small to mean anything", () => {
      expect(find(deriveFindings(two(), set(3)), "format_gap")).toEqual([]);
    });

    it("stays quiet when the category is genuinely mixed", () => {
      const ads = [
        ...set(2), ...set(2, { media_type: "video" }), ...set(2, { media_type: "carousel" }),
      ];
      expect(find(deriveFindings(two(), ads), "format_gap")).toEqual([]);
    });
  });

  describe("offers", () => {
    /**
     * ⚠️ THE MEASURED CASE. 21 live ads across three rivals, not one stating a
     * deal, and the old report rendered it as an empty section.
     */
    it("reports a category that sells on no terms at all", () => {
      const [f] = find(deriveFindings(two(), set(6)), "offer_gap");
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
      const [f] = find(deriveFindings(two(), ads), "offer_gap");
      expect(f.label).toBe("No guarantee, deadline, free shipping or bundle");
      expect(f.label).not.toMatch(/No a |, a /);
      expect(f.numerator).toBe(2);
      expect(f.denominator).toBe(6);
    });

    it("says nothing when every rung is contested", () => {
      const ads = set(6, {
        offer_kinds: ["discount", "price", "guarantee", "deadline", "free_shipping", "bundle"],
      });
      expect(find(deriveFindings(two(), ads), "offer_gap")).toEqual([]);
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
      expect(find(deriveFindings(two(), ads), "offer_gap")).toEqual([]);
    });
  });

  describe("angles", () => {
    /**
     * ⚠️ THREE RIVALS, NOT TWO, AND TWO WAS THE OLD FLOOR. A live two-rival run
     * printed "Time saved · 2 of 2" and "Ease of use · 2 of 2" under the words
     * "most of the set already leads here" — with two rivals every angle is
     * either 1/2 or 2/2, so both lists fire on every angle and neither carries
     * information.
     */
    it("reports what most of the set has converged on", () => {
      const rows = deriveFindings(three(), [
        ad("b1"), ad("b1"), ad("b2"), ad("b2"), ad("b3", { angle: "Safety" }),
      ]);
      const [f] = find(rows, "angle_crowded");
      expect(f.label).toBe("Entertainment");
      expect(f.numerator).toBe(2);
      expect(f.denominator).toBe(3);
    });

    it("separates what the set converged on from what one rival is alone on", () => {
      const rows = deriveFindings(three(), [
        ad("b1"), ad("b1"),
        ad("b2"), ad("b2"),
        ad("b3", { angle: "Safety" }), ad("b3", { angle: "Safety" }),
      ]);
      expect(find(rows, "angle_crowded").map((f) => f.label)).toEqual(["Entertainment"]);
      expect(find(rows, "angle_single").map((f) => f.label)).toEqual(["Safety"]);
    });
  });

  describe("cadence", () => {
    it("counts what the set has launched in the last quarter", () => {
      const ads = [...set(3), ...set(2, { started_on: daysAgo(10) })];
      const [f] = find(deriveFindings(two(), ads), "cadence");
      expect(f.label).toBe("2 new ads in 90 days");
      expect(f.numerator).toBe(2);
      expect(f.denominator).toBe(5);
    });

    it("says how many have outlasted the window, so the pace has a contrast", () => {
      const ads = [...set(3), ...set(2, { started_on: daysAgo(10) })];
      const [f] = find(deriveFindings(two(), ads), "cadence");
      expect(f.detail).toContain("3 ads have run longer");
    });

    it("says so when the whole set is running old creative", () => {
      const [f] = find(deriveFindings(two(), set(5)), "cadence");
      expect(f.label).toBe("No new ads in 90 days");
      expect(f.numerator).toBe(0);
    });
  });

  /**
   * ⚠️ THE MEASURED RUN THAT PROMPTED THIS. 27 stored ads, every one under 73
   * days, reported as "27 new ads in 90 days · 27 of 27" — a ratio of 1.0, which
   * says only that everything we could see is recent. The real finding is that
   * the set has proved nothing, and it is why the timeline's proven zone was
   * empty on the same page.
   */
  describe("durability, when nothing has survived the window", () => {
    const rows = () => deriveFindings(two(), set(8, { started_on: daysAgo(40) }));

    it("reports a durability gap instead of a tautological cadence", () => {
      expect(find(rows(), "cadence")).toEqual([]);
      const [f] = find(rows(), "durability_gap");
      expect(f.label).toBe("Nothing here has run past 90 days");
      expect(f.numerator).toBe(0);
      expect(f.denominator).toBe(8);
    });

    it("names both explanations, because the ads cannot tell them apart", () => {
      const [f] = find(rows(), "durability_gap");
      expect(f.detail).toMatch(/refreshes everything at once/);
      expect(f.detail).toMatch(/left the Ad Library/);
      expect(f.detail).toMatch(/no proven message here to copy/);
    });

    it("counts an ad launched today as inside the window", () => {
      const [f] = find(deriveFindings(two(), set(4, { started_on: today })), "durability_gap");
      expect(f.denominator).toBe(4);
    });

    it("goes quiet the moment one ad clears the rule", () => {
      const ads = [...set(7, { started_on: daysAgo(40) }), ad("b1", { started_on: daysAgo(120) })];
      expect(find(deriveFindings(two(), ads), "durability_gap")).toEqual([]);
      expect(find(deriveFindings(two(), ads), "cadence")).toHaveLength(1);
    });
  });

  /**
   * ⚠️ ONE ADVERTISER IS NOT A MARKET, AND THIS FILE USED TO SAY IT WAS. Live
   * run a00add42 kept 1 of 71 and rendered "not one rival has tested the rest",
   * "untouched by the whole set" and "most of the set already leads here" — four
   * findings, all about one company.
   */
  describe("a single rival", () => {
    const one = () => [brand("b1", "A")];

    it("makes no claim about formats", () => {
      expect(find(deriveFindings(one(), solo(12)), "format_gap")).toEqual([]);
    });

    it("makes no claim about offers", () => {
      expect(find(deriveFindings(one(), solo(6)), "offer_gap")).toEqual([]);
    });

    it("makes no claim about angles", () => {
      const rows = deriveFindings(one(), solo(6));
      expect(find(rows, "angle_crowded")).toEqual([]);
      expect(find(rows, "angle_single")).toEqual([]);
    });

    it("still reports the facts that are about the ads themselves", () => {
      const rows = deriveFindings(one(), solo(6), { candidatesFound: 71 });
      expect(rows.map((f) => f.kind)).toEqual(["cadence", "sample_limit"]);
    });

    it("says in words that this is one company, not the category", () => {
      const [f] = find(deriveFindings(one(), solo(6), { candidatesFound: 71 }), "sample_limit");
      expect(f.label).toBe("Only 1 rival found, out of 71 advertisers");
      expect(f.detail).toContain("one company's playbook");
      expect(f.numerator).toBe(1);
      expect(f.denominator).toBe(71);
    });
  });

  describe("sample", () => {
    it("says how thin the set behind every other count is", () => {
      const rows = deriveFindings(two(), set(5), { candidatesFound: 12 });
      const [f] = find(rows, "sample_limit");
      expect(f.label).toBe("2 of 12 advertisers");
      expect(f.detail).toContain("One strong new entrant");
    });

    it("stays quiet when the candidate count was never recorded", () => {
      expect(find(deriveFindings(two(), set(5)), "sample_limit")).toEqual([]);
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
    const rows = deriveFindings(two(), set(6), { candidatesFound: 9 });
    expect(rows.map((f) => f.position)).toEqual(rows.map((_, i) => i));
  });
});
