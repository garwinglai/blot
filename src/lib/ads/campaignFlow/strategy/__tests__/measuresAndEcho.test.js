import { describe, it, expect } from "vitest";
import { inventedMeasures, headlineRepeatsImage } from "../checkAdCopy";
import { measuresIn } from "@/lib/ads/creative/figures";

const name = (i) => `Ad ${i + 1}`;

// Live test 2026-10-02: ideas offered "0.0 kg CO₂e" and "4 oz. per shoe" with nothing behind them.
describe("measurements an ad gives", () => {
  const research = { sections: { product: { title: "Wool Runner", details: "Weighs 9.8 oz per shoe. Ships from a 2 km radius." } } };

  it("sends back one the business never gave, quoted as the ad says it", () => {
    const [fault] = inventedMeasures([{ hook: "0.0 kg CO₂e. Right on the page." }], research, "", name);
    expect(fault).toMatch(/^Ad 1 gives "0\.0 kg", a measurement nothing about this business gives/);
    expect(inventedMeasures([{ headline: "4 oz. per shoe" }], research, "", name)).toHaveLength(1);
  });

  it("keeps one the business gives, in the same unit, and leaves words that only look like units", () => {
    expect(inventedMeasures([{ hook: "9.8 oz. All day." }], research, "", name)).toEqual([]);
    expect(inventedMeasures([{ hook: "Fast on 5G", picture: "A 4K screen" }], research, "", name)).toEqual([]);
    expect(inventedMeasures([{ primary_text: "Weighs 2 oz" }], research, "the shoe weighs 2 oz", name)).toEqual([]);
    expect(measuresIn("12 miles, 3 lbs")).toEqual(["12 mi", "3 lb"]);
  });
});

// Live test 2026-10-02: "Soft enough to skip socks" set right under "Soft enough to wear sockless."
describe("a headline that says what the image says", () => {
  it("is sent back, a word and its longer form counted as one", () => {
    const [fault] = headlineRepeatsImage([{ hook: '"Soft enough to wear sockless."', headline: "Soft enough to skip socks" }], name);
    expect(fault).toMatch(/headline "Soft enough to skip socks" says what the words on the image already say/);
  });

  it("is left alone when it adds something, or the image has no words", () => {
    expect(headlineRepeatsImage([{ hook: "One pair. Whole trip.", headline: "The only shoes your carry-on needs" }], name)).toEqual([]);
    expect(headlineRepeatsImage([{ hook: "", headline: "Machine washable merino" }], name)).toEqual([]);
    expect(headlineRepeatsImage([{ hook: "Soft enough to wear sockless.", headline: "Machine washable merino" }], name)).toEqual([]);
  });
});
