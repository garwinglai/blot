import { describe, it, expect } from "vitest";
import {
  buildConversionEvidence, pixelSignal, pastObjectives, reachAtBudget,
} from "../conversionEvidence";

const PRODUCT = { title: "Ellie Pad", product_type: "physical", price_cents: 3495, product_url: "https://x.com/p" };

/** The real cached shape from loadPastMetaAdSets, with the objective now riding on it. */
const adSet = (over = {}) => ({
  campaign_objective: over.campaign_objective ?? "Sales",
  performance: {
    spend_cents: over.spend_cents ?? 50000,
    conversions: over.conversions ?? 20,
  },
});

describe("pixelSignal", () => {
  /**
   * ⚠️ RESOLVED VOLUMES ONLY, NEVER RAW NAMES. A live pixel fires "Lead | Try Free"
   * thirty times and not one is a lead — it fires on the click. These counts have
   * already been through the owner's own mapping.
   */
  it("separates money changing hands from details being collected", () => {
    expect(pixelSignal({ PURCHASE: 120, LEAD: 4 })).toEqual({
      purchases_28d: 120, leads_28d: 4, records_nothing: false,
    });
  });

  it("counts every signup-shaped event as a lead", () => {
    const s = pixelSignal({ LEAD: 3, COMPLETE_REGISTRATION: 5, SUBSCRIBE: 2 });
    expect(s.leads_28d).toBe(10);
    expect(s.purchases_28d).toBe(0);
  });

  /** A pixel that fires plenty and converts nothing needs opposite advice to a quiet one. */
  it("says plainly when nothing on the pixel is a conversion", () => {
    expect(pixelSignal({ PAGE_VIEW: 900 }).records_nothing).toBe(true);
  });

  it("reads an unreadable pixel as unknown rather than empty", () => {
    expect(pixelSignal(null)).toBeNull();
    expect(pixelSignal(undefined)).toBeNull();
  });
});

describe("pastObjectives", () => {
  /**
   * ⚠️ BY THE DECLARED OBJECTIVE, not by what happened to convert. A leads campaign that
   * caught one stray purchase is still a leads campaign — that is what the owner asked
   * Meta to go and find.
   */
  it("groups their history by what each campaign asked Meta for", () => {
    const out = pastObjectives([
      adSet({ campaign_objective: "Leads", spend_cents: 34547, conversions: 1 }),
      adSet({ campaign_objective: "Leads", spend_cents: 2000, conversions: 3 }),
      adSet({ campaign_objective: "Sales", spend_cents: 10000, conversions: 8 }),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ objective: "LEADS", ad_sets: 2, results: 4, spend_display: "$365.47" });
    expect(out[1].objective).toBe("SALES");
  });

  it("folds legacy Meta objective spellings into the Blot five", () => {
    expect(pastObjectives([adSet({ campaign_objective: "LEAD_GENERATION" })])[0].objective).toBe("LEADS");
    expect(pastObjectives([adSet({ campaign_objective: "OUTCOME_SALES" })])[0].objective).toBe("SALES");
  });

  it("ignores anything that never delivered", () => {
    expect(pastObjectives([adSet({ spend_cents: 0 })])).toEqual([]);
  });
});

/**
 * ## What the goal beat may NOT claim
 *
 * ⚠️ ABSENCE IS A FIRST-CLASS ANSWER HERE. Most owners at this beat have no Meta
 * connection and no history, and that is exactly when a model asked to "read how this
 * business converts" invents a reading. Naming the gap is what turns a confident guess
 * into "I can't see your pixel, so I'm going on what you sell".
 */
describe("buildConversionEvidence", () => {
  it("hands over the pixel and the history when both are there", () => {
    const e = buildConversionEvidence({
      product: PRODUCT,
      pixelVolumes: { PURCHASE: 80 },
      metaConnected: true,
      pastAdSets: [adSet()],
    });
    expect(e.pixel.purchases_28d).toBe(80);
    expect(e.past_objectives[0].objective).toBe("SALES");
    expect(e.product.price_display).toBe("$34.95");
    expect(e.blind_to).toEqual([]);
  });

  it("refuses to imply it looked at an account that is not connected", () => {
    const e = buildConversionEvidence({ product: PRODUCT, metaConnected: false });
    expect(e.pixel).toBeNull();
    expect(e.blind_to.join(" ")).toMatch(/no Meta account connected/);
    expect(e.blind_to.join(" ")).toMatch(/Do not imply you looked/);
  });

  it("separates a pixel it could not read from one that records nothing", () => {
    const unreadable = buildConversionEvidence({
      product: PRODUCT, metaConnected: true, pixelVolumes: null, pastAdSets: [],
    });
    expect(unreadable.blind_to.join(" ")).toMatch(/could not be read/);

    const quiet = buildConversionEvidence({
      product: PRODUCT, metaConnected: true, pixelVolumes: { PAGE_VIEW: 40 }, pastAdSets: [],
    });
    expect(quiet.pixel.records_nothing).toBe(true);
    expect(quiet.blind_to.join(" ")).not.toMatch(/pixel could not be read/);
  });

  it("says a connected account with no spend has no past objectives to reason from", () => {
    const e = buildConversionEvidence({
      product: PRODUCT, metaConnected: true, pixelVolumes: { PURCHASE: 3 }, pastAdSets: [],
    });
    expect(e.blind_to.join(" ")).toMatch(/no campaign that ever spent/);
  });

  it("names an unrecorded product type rather than guessing one", () => {
    const e = buildConversionEvidence({
      product: { ...PRODUCT, product_type: null }, metaConnected: true,
      pixelVolumes: { PURCHASE: 1 }, pastAdSets: [adSet()],
    });
    expect(e.blind_to.join(" ")).toMatch(/What kind of thing this is/);
  });

  it("does not throw when it is handed nothing at all", () => {
    expect(() => buildConversionEvidence({})).not.toThrow();
    expect(buildConversionEvidence({}).product).toBeNull();
  });
});

/**
 * ## ⚠️ CONNECTED TWICE IS NOT DISCONNECTED
 *
 * resolveAdAccount refuses to GUESS between several accounts, which is right — planning
 * one business's campaign off another's numbers produces a read that is real, specific
 * and about somebody else. The first version of the goal-beat tool turned that refusal
 * into "no Meta account connected". Live 2026-09-12 an owner with TWO accounts and 45
 * imported campaigns was told "I can't see your Meta account or pixel" in the first
 * message and again in the second, and eight minutes later the same conversation asked
 * which of their two accounts to use.
 */
describe("an owner with more than one ad account", () => {
  it("is never told their account is not connected", () => {
    const e = buildConversionEvidence({
      product: PRODUCT, metaConnected: false, accountsPendingChoice: 2,
    });
    const said = e.blind_to.join(" ");
    expect(said).toMatch(/2 ad accounts connected/);
    expect(said).toMatch(/NOT that you cannot see their account/);
    expect(said).not.toMatch(/there is no Meta account connected/);
  });

  it("still says plainly that nothing is connected when nothing is", () => {
    const e = buildConversionEvidence({ product: PRODUCT, metaConnected: false });
    expect(e.blind_to.join(" ")).toMatch(/there is no Meta account connected/);
    expect(e.accounts_pending_choice).toBe(0);
  });

  /** One account that simply failed to resolve is the disconnected case, not the ambiguous one. */
  it("does not treat a single unresolved account as ambiguous", () => {
    const e = buildConversionEvidence({
      product: PRODUCT, metaConnected: false, accountsPendingChoice: 1,
    });
    expect(e.blind_to.join(" ")).toMatch(/there is no Meta account connected/);
  });
});

/**
 * ## ⚠️ SEVERAL PIXELS IS NOT BLINDNESS
 *
 * The old branch fired on a null pixel and said one thing: "the pixel could not be read".
 * Nothing pins a pixel until a BUILD finishes, so an owner who has never completed one
 * was told that about an account carrying three live pixels. Reported twice by the owner:
 * "blot keeps saying it can't read the pixel - when in fact there are pixels."
 */
describe("which pixel to read from", () => {
  const withChoice = (choice, over = {}) => buildConversionEvidence({
    product: PRODUCT, metaConnected: true, pastAdSets: [adSet()], pixelChoice: choice, ...over,
  });

  it("asks which one, and never calls it blindness", () => {
    const e = withChoice({
      state: "choose",
      pixels: [
        { id: "1", name: "Main Site", recency: "fired today", status: "active" },
        { id: "2", name: "Old Store", recency: "last fired 6 months ago", status: "cold_start" },
      ],
    });
    expect(e.ask_which_pixel.pixels).toHaveLength(2);
    expect(e.ask_which_pixel.say).toMatch(/Found 2 pixels/);
    expect(e.ask_which_pixel.say).toMatch(/Do NOT say you cannot see their pixel/);
    expect(e.blind_to.join(" ")).not.toMatch(/pixel/);
  });

  /** The recency is what makes it answerable. A bare list of names is a form field. */
  it("carries when each one last fired", () => {
    const e = withChoice({
      state: "choose",
      pixels: [{ id: "1", name: "Main Site", recency: "fired today", status: "active" },
        { id: "2", name: "Old", recency: "never fired", status: "cold_start" }],
    });
    expect(e.ask_which_pixel.pixels.map((p) => p.recency)).toEqual(["fired today", "never fired"]);
  });

  it("says no pixel is ASSIGNED rather than that none exists", () => {
    const e = withChoice({ state: "none", pixels: [] });
    expect(e.ask_which_pixel).toBeNull();
    expect(e.blind_to.join(" ")).toMatch(/NO pixel assigned/);
    expect(e.blind_to.join(" ")).toMatch(/invisible to us permanently/);
  });

  /** A lookup that threw is not an empty account, and must not be reported as one. */
  it("separates a failed lookup from an account with no pixels", () => {
    const e = withChoice({ state: "none", unreadable: true, pixels: [] });
    expect(e.blind_to.join(" ")).toMatch(/could not be read at all/);
    expect(e.blind_to.join(" ")).toMatch(/not that they have no pixel/);
  });

  it("says nothing about choosing when one pixel was read", () => {
    const e = withChoice({ state: "read", pixelId: "1", pinned: true }, { pixelVolumes: { PURCHASE: 12 } });
    expect(e.ask_which_pixel).toBeNull();
    expect(e.pixel.purchases_28d).toBe(12);
    expect(e.blind_to.join(" ")).not.toMatch(/pixel/);
  });

  /** No resolver verdict at all keeps the old sentence — old callers must not change behaviour. */
  it("falls back to the original wording when no verdict was passed", () => {
    const e = buildConversionEvidence({ product: PRODUCT, metaConnected: true, pastAdSets: [adSet()] });
    expect(e.blind_to.join(" ")).toMatch(/pixel could not be read/);
  });
});

/**
 * ## ⚠️ THE GOAL BEAT RECOMMENDED AN OBJECTIVE AND THEN ARGUED AGAINST IT
 *
 * Live 2026-09-12, with the budget rung correctly ahead of the goal rung: Blot
 * recommended Leads at $50/day, the owner agreed, and the very next message said "$50/day
 * is below what this campaign needs to work properly... the recommended floor is
 * $945/day". Both true. In that order it reads as a reversal, and the owner has just
 * agreed to something Blot no longer seems to believe.
 */
describe("sizing the objective to the budget they already named", () => {
  it("says how many results a week this budget buys at their own cost", () => {
    // $50/day × 7 = $350 a week. At $35 a lead that is 10 a week.
    expect(reachAtBudget({ costPerResultCents: 3500, dailyBudgetCents: 5000 }))
      .toMatchObject({ weekly_results: 10, clears_learning: false });
  });

  it("clears the threshold once the volume is really there", () => {
    expect(reachAtBudget({ costPerResultCents: 500, dailyBudgetCents: 5000 }).clears_learning).toBe(true);
  });

  it("says what it would take to clear it", () => {
    expect(reachAtBudget({ costPerResultCents: 3500, dailyBudgetCents: 5000 }).daily_to_clear_cents)
      .toBeGreaterThan(5000);
  });

  it("answers nothing when either half is unknown", () => {
    expect(reachAtBudget({ costPerResultCents: null, dailyBudgetCents: 5000 })).toBeNull();
    expect(reachAtBudget({ costPerResultCents: 3500, dailyBudgetCents: null })).toBeNull();
  });

  /** ⚠️ THEIR OWN NUMBERS OR NONE. Never a category estimate wearing their history. */
  it("prices each past objective from what it really cost them", () => {
    const out = pastObjectives(
      [adSet({ campaign_objective: "Leads", spend_cents: 35000, conversions: 10 })],
      "USD", 5000,
    );
    expect(out[0].cost_per_result_display).toBe("$35");
    expect(out[0].weekly_results_at_this_budget).toBe(10);
    expect(out[0].clears_learning).toBe(false);
  });

  it("reports no cost at all for an objective that never converted", () => {
    const out = pastObjectives(
      [adSet({ campaign_objective: "Traffic", spend_cents: 9000, conversions: 0 })],
      "USD", 5000,
    );
    expect(out[0].cost_per_result_display).toBeNull();
    expect(out[0]).not.toHaveProperty("clears_learning");
  });

  it("says nothing about reach when no budget is on record yet", () => {
    const out = pastObjectives(
      [adSet({ campaign_objective: "Leads", spend_cents: 35000, conversions: 10 })], "USD",
    );
    expect(out[0].cost_per_result_display).toBe("$35");
    expect(out[0]).not.toHaveProperty("weekly_results_at_this_budget");
  });

  /**
   * ⚠️ NAMING THE GAP IS WHAT STOPS THE REVERSAL. With no past cost per result there is
   * no honest way to say whether the budget reaches the learning floor, and the
   * projection that could say it runs two rungs later.
   */
  it("tells Blot to say the budget is unpriced rather than reverse itself later", () => {
    const e = buildConversionEvidence({
      product: PRODUCT, metaConnected: true, dailyBudgetCents: 5000,
      pixelVolumes: { PURCHASE: 2 },
      pastAdSets: [adSet({ campaign_objective: "Traffic", spend_cents: 9000, conversions: 0 })],
    });
    const said = e.blind_to.join(" ");
    expect(said).toMatch(/whether this budget reaches Meta's ~50-a-week learning threshold cannot be answered yet/);
    expect(said).toMatch(/reads as changing your mind/);
  });

  it("stays quiet about pricing when their history already answers it", () => {
    const e = buildConversionEvidence({
      product: PRODUCT, metaConnected: true, dailyBudgetCents: 5000,
      pixelVolumes: { PURCHASE: 2 },
      pastAdSets: [adSet({ campaign_objective: "Leads", spend_cents: 35000, conversions: 10 })],
    });
    expect(e.blind_to.join(" ")).not.toMatch(/cannot be answered yet/);
  });

  /** No budget on record is the old behaviour, and must not grow a new warning. */
  it("says nothing about the budget before one is named", () => {
    const e = buildConversionEvidence({
      product: PRODUCT, metaConnected: true, pixelVolumes: { PURCHASE: 2 }, pastAdSets: [],
    });
    expect(e.blind_to.join(" ")).not.toMatch(/learning threshold/);
  });
});
