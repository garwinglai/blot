import { describe, it, expect } from "vitest";
import { angleKey, angleMatrix, angleSplit, offerTable, hookMix } from "../angleMatrix";

const NOW = Date.parse("2026-09-01T00:00:00.000Z");
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();

const ad = (angle, extra = {}) => ({
  ad_delivery_start_time: daysAgo(extra.days ?? 10),
  angle,
  ...extra,
});
const brand = (page_name, ads) => ({ page_name, ads });

describe("angleKey", () => {
  it("folds casing and punctuation so one angle is not counted twice", () => {
    expect(angleKey("Durability")).toBe(angleKey("durability"));
    expect(angleKey("Price / value")).toBe(angleKey("price value"));
  });

  it("is empty for nothing, so a blank label cannot become an angle", () => {
    expect(angleKey(null)).toBe("");
    expect(angleKey("   ")).toBe("");
  });
});

describe("angleMatrix", () => {
  const brands = [
    brand("Rhykin", [ad("Durability", { days: 200 }), ad("Price"), ad("durability")]),
    brand("PuppyPad", [ad("Price"), ad("Convenience")]),
    brand("Furbo", [ad("Price")]),
  ];

  it("counts brands and ads per angle", () => {
    const m = angleMatrix(brands, NOW);
    const price = m.find((a) => a.key === "price");
    expect(price.brands.sort()).toEqual(["Furbo", "PuppyPad", "Rhykin"]);
    expect(price.ads).toBe(3);
  });

  /**
   * ⚠️ ONE BRAND RUNNING AN ANGLE TWELVE TIMES IS ONE BRAND'S BET; THREE BRANDS
   * RUNNING IT SEPARATELY IS WHAT THE CATEGORY HAS CONVERGED ON. Ranking by ad
   * count would put a single advertiser's variation spree above a genuine
   * consensus, which is the opposite of the finding this exists to surface.
   */
  it("ranks by how many rivals run it, not by how many ads", () => {
    const lopsided = [
      brand("A", [ad("Solo"), ad("Solo"), ad("Solo"), ad("Solo")]),
      brand("B", [ad("Shared")]),
      brand("C", [ad("Shared")]),
    ];
    expect(angleMatrix(lopsided, NOW)[0].key).toBe("shared");
  });

  it("counts one brand once however many ads it runs on that angle", () => {
    const m = angleMatrix(brands, NOW);
    expect(m.find((a) => a.key === "durability").brands).toEqual(["Rhykin"]);
    expect(m.find((a) => a.key === "durability").ads).toBe(2);
  });

  it("carries the longest run on the angle, which is the only durability evidence there is", () => {
    const m = angleMatrix(brands, NOW);
    expect(m.find((a) => a.key === "durability").longestDays).toBe(200);
  });

  it("keeps the first spelling it saw as the display name", () => {
    const m = angleMatrix([brand("A", [ad("Durability"), ad("DURABILITY")])], NOW);
    expect(m[0].name).toBe("Durability");
  });

  it("ignores untagged ads instead of inventing an angle for them", () => {
    const m = angleMatrix([brand("A", [{ angle: null }, {}, ad("Price")])], NOW);
    expect(m).toHaveLength(1);
    expect(m[0].key).toBe("price");
  });

  it("survives malformed input without throwing", () => {
    expect(angleMatrix(null)).toEqual([]);
    expect(angleMatrix([null, { ads: null }])).toEqual([]);
  });
});

describe("angleSplit", () => {
  const matrix = angleMatrix(
    [
      brand("A", [ad("Price"), ad("Speed")]),
      brand("B", [ad("Price")]),
      brand("C", [ad("Price")]),
      brand("D", [ad("Trust")]),
    ],
    NOW,
  );

  it("calls an angle crowded when most of the set runs it", () => {
    const { crowded } = angleSplit(matrix, 4);
    expect(crowded.map((a) => a.key)).toEqual(["price"]);
  });

  it("lists the angles only one rival is trying", () => {
    const { lonely } = angleSplit(matrix, 4);
    expect(lonely.map((a) => a.key).sort()).toEqual(["speed", "trust"]);
  });

  /**
   * ⚠️ WITH ONE RIVAL THERE IS NO CONVERGENCE TO REPORT. Every angle would be
   * both "everything they run" and "the only one running it", which is true and
   * says nothing.
   */
  it("reports nothing lonely when there is only one rival to compare against", () => {
    const solo = angleMatrix([brand("A", [ad("Price")])], NOW);
    expect(angleSplit(solo, 1).lonely).toEqual([]);
  });

  it("never calls a single-brand angle crowded", () => {
    const { crowded } = angleSplit(matrix, 4);
    expect(crowded.every((a) => a.brands.length >= 2)).toBe(true);
  });

  /**
   * ⚠️ TWO RIVALS IS ALSO TOO FEW, AND THE FLOOR USED TO BE TWO. A live run
   * printed "Time saved · 2 of 2" and "Ease of use · 2 of 2" under "most of the
   * set already leads here": with two rivals every angle is 1/2 or 2/2, so both
   * lists fire on every angle and neither carries information. Three is the
   * smallest set where "most" can exclude somebody.
   */
  describe("two rivals cannot converge", () => {
    const pair = angleMatrix([
      brand("A", [ad("Time saved"), ad("Ease of use")]),
      brand("B", [ad("Time saved"), ad("Ease of use")]),
    ], NOW);

    it("reports nothing crowded", () => {
      expect(angleSplit(pair, 2).crowded).toEqual([]);
    });

    it("reports nothing lonely either", () => {
      const split = angleMatrix([
        brand("A", [ad("Time saved")]),
        brand("B", [ad("Price")]),
      ], NOW);
      expect(angleSplit(split, 2).lonely).toEqual([]);
    });

    it("starts speaking at three", () => {
      const trio = angleMatrix([
        brand("A", [ad("Time saved")]),
        brand("B", [ad("Time saved")]),
        brand("C", [ad("Price")]),
      ], NOW);
      expect(angleSplit(trio, 3).crowded.map((a) => a.key)).toEqual(["time saved"]);
      expect(angleSplit(trio, 3).lonely.map((a) => a.key)).toEqual(["price"]);
    });
  });
});

describe("offerTable", () => {
  it("dedupes the same offer repeated across a brand's ads", () => {
    const rows = offerTable([
      brand("A", [{ offer: "Free shipping over $50" }, { offer: "Free shipping over $50" }, { offer: "60 day returns" }]),
      brand("B", [{ offer: null }]),
    ]);
    expect(rows).toEqual([{ page_name: "A", offers: ["Free shipping over $50", "60 day returns"] }]);
  });

  /**
   * ⚠️ THE MODEL COPIES THE AD'S OWN CASING, so one promotion across four ads
   * comes back as "Free Shipping" and "Free shipping". Measured live on a
   * five-brand run: an exact-string Set kept both and the row read as two
   * offers. The first spelling wins so the advertiser's own words survive.
   */
  it("folds offers that differ only in casing or spacing", () => {
    const rows = offerTable([
      brand("A", [
        { offer: "Free Shipping" },
        { offer: "free shipping" },
        { offer: "Free  Shipping" },
      ]),
    ]);
    expect(rows[0].offers).toEqual(["Free Shipping"]);
  });

  it("keeps offers that genuinely differ, like two shipping thresholds", () => {
    const rows = offerTable([
      brand("A", [{ offer: "Free Shipping Over $100" }, { offer: "Free Shipping Over $98" }]),
    ]);
    expect(rows[0].offers).toHaveLength(2);
  });

  it("drops brands whose ads state no offer, rather than showing an empty row", () => {
    expect(offerTable([brand("B", [{}, { offer: "  " }])])).toEqual([]);
  });
});

describe("hookMix", () => {
  it("counts how the category opens its ads, most common first", () => {
    const mix = hookMix([
      brand("A", [{ hook: "UGC" }, { hook: "ugc" }]),
      brand("B", [{ hook: "Founder to camera" }]),
    ]);
    expect(mix.map((h) => [h.key, h.ads])).toEqual([["ugc", 2], ["founder to camera", 1]]);
  });

  it("ignores ads with no hook", () => {
    expect(hookMix([brand("A", [{}, { hook: "" }])])).toEqual([]);
  });
});
