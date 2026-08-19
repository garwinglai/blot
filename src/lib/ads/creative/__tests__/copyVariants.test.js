import { describe, it, expect } from "vitest";
import {
  resolveTextVariants, copyWithVariants, nearDuplicate, inventsAFigure, META_TEXT_MAX,
} from "../copyVariants";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";

/**
 * ⚠️ MANY WORDINGS, ONE ARGUMENT. Every test below exists to keep this from
 * turning into Dynamic Creative, where five lines become five angles inside one
 * ad and the analyzer can no longer say which argument worked.
 */
describe("resolveTextVariants", () => {
  const base = { maxChars: META_LIMITS.headline.api_max };

  it("keeps the approved line first, always", () => {
    const { texts } = resolveTextVariants({
      ...base,
      primary: "Meta ads that run themselves",
      alternates: ["Your campaigns, built by AI", "Stop guessing at ad budgets"],
    });
    expect(texts[0]).toBe("Meta ads that run themselves");
    expect(texts).toHaveLength(3);
  });

  it("ships the primary alone when the writer offered nothing", () => {
    const { texts } = resolveTextVariants({ ...base, primary: "Meta ads that run themselves" });
    expect(texts).toEqual(["Meta ads that run themselves"]);
  });

  it("returns nothing at all when there is no primary", () => {
    expect(resolveTextVariants({ ...base, primary: "   ", alternates: ["x"] }).texts).toEqual([]);
  });

  /**
   * ⚠️ GATE 1. Quietly running four rewrites of a sentence the advertiser wrote
   * and approved is approval theatre — the card says "here is your copy" and
   * Meta serves something they never read.
   */
  it("does not A/B test the owner's own words", () => {
    const { texts, dropped } = resolveTextVariants({
      ...base,
      primary: "We refund your subscription if your ads don't earn it back",
      alternates: ["Money back if it doesn't work", "Risk-free for 3 months"],
      ownerStated: true,
    });
    expect(texts).toEqual(["We refund your subscription if your ads don't earn it back"]);
    expect(dropped.map((d) => d.reason)).toEqual(["owner_stated", "owner_stated"]);
  });

  /**
   * ⚠️ GATE 2, AND THE ONE THAT MATTERS MOST. A human reads the primary
   * carefully on the approval card. Nobody reads alternate four that carefully,
   * so it is exactly where an invented statistic gets into a paid ad.
   */
  it("drops an alternate that names money the approved copy never named", () => {
    const { texts, dropped } = resolveTextVariants({
      ...base,
      primary: "Agency-level Meta ads for $59 a month",
      alternates: ["Agency work, $59 a month", "Save $4,000 a month on agency fees"],
      approvedTexts: ["Agency-level Meta ads for $59 a month"],
    });
    expect(texts).toEqual(["Agency-level Meta ads for $59 a month", "Agency work, $59 a month"]);
    expect(dropped).toEqual([{ text: "Save $4,000 a month on agency fees", reason: "invented_figure" }]);
  });

  it("allows a figure the approved copy states in a different field", () => {
    const { texts } = resolveTextVariants({
      ...base,
      primary: "Agency-level Meta ads, handled",
      alternates: ["Agency-level Meta ads for $59 a month"],
      approvedTexts: ["Agency-level Meta ads, handled", "$59 a month, cancel anytime"],
    });
    expect(texts).toHaveLength(2);
  });

  // The multiplication sign is the spelling that already slipped a guard once.
  it("catches an invented multiple written with ×, not just x", () => {
    const { dropped } = resolveTextVariants({
      ...base,
      primary: "Better returns on every campaign",
      alternates: ["4.2× ROAS in month one"],
    });
    expect(dropped[0].reason).toBe("invented_figure");
  });

  /** ⚠️ GATE 3. Two wordings a comma apart teach Meta nothing and burn a slot. */
  it("drops a reworded copy of a line it already kept", () => {
    const { texts, dropped } = resolveTextVariants({
      ...base,
      primary: "Stop wasting money on Meta ads",
      alternates: ["Stop wasting money on your Meta ads", "Your budget is going to the wrong people"],
    });
    expect(texts).toEqual([
      "Stop wasting money on Meta ads",
      "Your budget is going to the wrong people",
    ]);
    expect(dropped[0].reason).toBe("near_duplicate");
  });

  it("keeps two short headlines that genuinely differ", () => {
    const { texts } = resolveTextVariants({
      ...base,
      primary: "Ads on autopilot",
      alternates: ["Your AI media buyer", "Built in 60 seconds"],
    });
    expect(texts).toHaveLength(3);
  });

  /** ⚠️ GATE 4. One over-long alternate must never cost the whole ad. */
  it("drops an unshippable alternate instead of letting Meta reject the ad", () => {
    const { texts, dropped } = resolveTextVariants({
      ...base,
      primary: "Ads on autopilot",
      alternates: ["x".repeat(META_LIMITS.headline.api_max + 1)],
    });
    expect(texts).toEqual(["Ads on autopilot"]);
    expect(dropped[0].reason).toBe("too_long");
  });

  it("never sends Meta more than it accepts", () => {
    const { texts, dropped } = resolveTextVariants({
      ...base,
      primary: "One",
      alternates: ["Two things here", "Three other things", "Four separate items", "Five different words", "Six unrelated phrases"],
    });
    expect(texts).toHaveLength(META_TEXT_MAX);
    expect(dropped.some((d) => d.reason === "over_meta_cap")).toBe(true);
  });

  it("says why each variant was dropped", () => {
    const { dropped } = resolveTextVariants({
      ...base,
      primary: "Ads on autopilot",
      alternates: ["Ads on autopilot", "Cut your CPA by 40%"],
    });
    expect(dropped).toEqual([
      { text: "Ads on autopilot", reason: "near_duplicate" },
      { text: "Cut your CPA by 40%", reason: "invented_figure" },
    ]);
  });
});

describe("nearDuplicate", () => {
  it("sees through a reordered clause", () => {
    expect(nearDuplicate("Built for founders, not agencies", "Not for agencies, built for founders")).toBe(true);
  });
  it("lets a genuinely different argument through", () => {
    expect(nearDuplicate("Built for founders, not agencies", "Your ad budget deserves better")).toBe(false);
  });
  it("compares very short lines exactly, not by ratio", () => {
    expect(nearDuplicate("Ads on autopilot", "Ads on autopilot")).toBe(true);
    expect(nearDuplicate("Ads on autopilot", "Ads, automated")).toBe(false);
  });
  it("treats an empty line as nothing to match", () => {
    expect(nearDuplicate("", "anything")).toBe(false);
  });
});

describe("inventsAFigure", () => {
  it("ignores a number that is not money, a percent or a multiple", () => {
    expect(inventsAFigure("Built in 60 seconds", ["Ads on autopilot"])).toBe(false);
  });
  it("flags a percentage nothing vouches for", () => {
    expect(inventsAFigure("Cut your CPA 40%", ["Ads on autopilot"])).toBe(true);
  });
});

describe("copyWithVariants", () => {
  const generated = {
    primary_text: "Your Meta ads are running on guesswork. Blot builds the campaign, writes the ads and watches the numbers so you don't have to.",
    primary_text_alternates: [
      "You are the media buyer now, and it shows. Blot plans the campaign, makes the creative and reads the results for you.",
      "Most founders run ads by feel. Blot runs them on evidence, start to finish.",
    ],
    headline: "Meta ads that run themselves",
    headline_alternates: ["Your AI media buyer", "Campaigns built in 60 seconds"],
    description: "Built, launched, watched",
  };

  it("hands the draft the full shape cohort_drafts stores", () => {
    const { copy } = copyWithVariants({ generated, limits: META_LIMITS });
    expect(copy.primary_texts).toHaveLength(3);
    expect(copy.headlines).toHaveLength(3);
    expect(copy.headlines[0]).toEqual({ text: "Meta ads that run themselves", length: 28 });
  });

  /**
   * ⚠️ DESCRIPTION SHIPS ALONE ON PURPOSE — it does not render on Stories, Reels
   * or most feed placements, so a second one buys nothing and costs review
   * attention on the approval card.
   */
  it("never multiplies the description", () => {
    const { copy } = copyWithVariants({
      generated: { ...generated, description_alternates: ["a", "b"] },
      limits: META_LIMITS,
    });
    expect(copy.descriptions).toHaveLength(1);
  });

  it("honours the owner's words per field, not across the whole ad", () => {
    const { copy } = copyWithVariants({
      generated, limits: META_LIMITS, ownerStated: { headline: true },
    });
    expect(copy.headlines).toHaveLength(1);
    expect(copy.primary_texts).toHaveLength(3);
  });

  it("degrades to exactly what shipped before variants existed", () => {
    const { copy } = copyWithVariants({
      generated: { primary_text: "One body", headline: "One headline" },
      limits: META_LIMITS,
    });
    expect(copy.primary_texts).toHaveLength(1);
    expect(copy.headlines).toHaveLength(1);
    expect(copy.descriptions).toEqual([]);
  });

  it("labels every drop with the field it came from", () => {
    const { dropped } = copyWithVariants({
      generated: { ...generated, headline_alternates: ["Cut your CPA 40%"] },
      limits: META_LIMITS,
    });
    expect(dropped).toEqual([
      { text: "Cut your CPA 40%", reason: "invented_figure", field: "headline" },
    ]);
  });
});

/**
 * ⚠️ GATE 5, AND IT RE-OPENS AN OLD WOUND IF IT IS MISSING. The agreed hook is
 * binding by containment — that rule was written after a campaign shipped
 * without the line the owner had just approved. Generating three more bodies
 * puts it back at risk in a new way: the approved line would appear in one
 * impression of four and the other three would open with something nobody saw.
 */
describe("the agreed hook survives into every variant", () => {
  const hook = "Your ads are running on guesswork";

  it("drops an alternate that threw the approved opener away", () => {
    const { texts, dropped } = resolveTextVariants({
      maxChars: META_LIMITS.primary_text.api_max,
      primary: `${hook}. Blot builds the campaign and reads the numbers for you.`,
      alternates: [
        `${hook}. Blot plans it, makes it and watches it, start to finish.`,
        "Most founders run ads by feel. Blot runs them on evidence.",
      ],
      mustContain: hook,
    });
    expect(texts).toHaveLength(2);
    expect(dropped).toEqual([
      { text: "Most founders run ads by feel. Blot runs them on evidence.", reason: "dropped_agreed_line" },
    ]);
  });

  it("counts the line as carried when only punctuation moved", () => {
    const { texts } = resolveTextVariants({
      maxChars: META_LIMITS.primary_text.api_max,
      primary: `${hook}. Blot builds the campaign and reads the numbers for you.`,
      alternates: [`"${hook}" — and Blot fixes that, from plan to launch.`],
      mustContain: hook,
    });
    expect(texts).toHaveLength(2);
  });

  /**
   * ⚠️ GATE WHERE YOU CAN BE SURE. The writer is allowed to tighten an agreed
   * hook for rhythm. Once it has, there is no verbatim anchor left, and
   * demanding one would drop every alternate on every ad with a directed hook.
   */
  it("stops enforcing once the lead itself has reworded the hook", () => {
    const { texts, dropped } = resolveTextVariants({
      maxChars: META_LIMITS.primary_text.api_max,
      primary: "Running ads on guesswork? Blot builds the campaign for you.",
      alternates: ["Most founders run ads by feel. Blot runs them on evidence."],
      mustContain: hook,
    });
    expect(texts).toHaveLength(2);
    expect(dropped).toEqual([]);
  });

  it("binds the body but leaves alternate headlines free to say something else", () => {
    const { copy } = copyWithVariants({
      generated: {
        primary_text: `${hook}. Blot builds the campaign and reads the numbers for you.`,
        primary_text_alternates: ["Most founders run ads by feel. Blot runs them on evidence."],
        headline: "Meta ads that run themselves",
        headline_alternates: ["Your AI media buyer", "Built in 60 seconds"],
      },
      limits: META_LIMITS,
      agreedHook: hook,
    });
    expect(copy.primary_texts).toHaveLength(1);
    expect(copy.headlines).toHaveLength(3);
  });
});
