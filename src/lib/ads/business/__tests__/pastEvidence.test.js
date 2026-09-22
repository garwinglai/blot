import { describe, it, expect } from "vitest";
import {
  selectPastEvidence,
  buildDiagnosisIntent,
  intendedEventType,
  pickerCandidates,
  productVerdict,
  SPEND_FLOOR_CENTS,
} from "../pastEvidence";

/**
 * ⚠️ This fixture matches the real cached shape from
 * conversations.metadata.strategist_cache.past_meta_ad_sets.data — nested
 * `performance` and `dates_active`, cents fields, exactly as loadPastMetaAdSets
 * returns them, not an invented shape.
 */
const adSet = (over = {}) => ({
  ad_set_id: over.ad_set_id || "as_1",
  campaign_id: over.campaign_id || "c_1",
  campaign_name: over.campaign_name || "Blot | Sales | 2026-07",
  ad_set_name: over.ad_set_name || "All Audience Ad Set",
  dates_active: { days_active: over.days_active ?? 30, start: null, end: null },
  campaign_objective: over.campaign_objective ?? null,
  tagged_product_id: over.tagged_product_id ?? null,
  performance: {
    spend_cents: over.spend_cents ?? 200000,
    conversions: over.conversions ?? 120,
    event_type: over.event_type ?? "purchase",
    cost_per_event_cents: over.cost_per_event_cents ?? 1666,
    killed_in_learning: over.killed_in_learning ?? false,
    learning_phase_exited: over.learning_phase_exited ?? true,
  },
});

describe("the reliability floor", () => {
  it("keeps a campaign with real spend, real results and a real run", () => {
    const out = selectPastEvidence({ pastAdSets: [adSet()], objective: "SALES" });
    expect(out.used_count).toBe(1);
    expect(out.reliability).toBe("strong");
    expect(out.found_but_unused).toBe(false);
  });

  it("refuses a single conversion no matter how expensive it was", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ spend_cents: 34547, conversions: 1, cost_per_event_cents: 34547, event_type: "lead" })],
      objective: "LEADS",
    });
    expect(out.used_count).toBe(0);
    expect(out.set_aside[0].why).toMatch(/too few results to average/);
    // ⚠️ AND IT TAKES NOTHING WITH IT. See the "no figures travel" block below.
    expect(out.set_aside[0].why).not.toMatch(/\$|\d/);
  });

  /**
   * ⚠️ THE BAR IS NAMED IN FULL ON A CAMPAIGN BEING USED, where the numbers are already
   * in play and the caveat has to be checkable. On a campaign being SET ASIDE the same
   * sentence is half of an average nobody should compute — see below.
   */
  it("names the dollar bar it applied on a caveat, rather than saying low spend", () => {
    // Through the owner's own pick, which is the one way a blocked campaign stays USED —
    // and its caveats keep every figure, because those numbers are now in play.
    const out = selectPastEvidence({
      pastAdSets: [adSet({ spend_cents: SPEND_FLOOR_CENTS - 1, conversions: 40 })],
      objective: "SALES",
      pinnedCampaignId: "c_1",
    });
    expect(out.used[0].caveats.join("; ")).toContain("$49.99 spent, under the $50");
  });

  it("says the same thing without the figure once the campaign is set aside", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ spend_cents: SPEND_FLOOR_CENTS - 1, conversions: 40 })],
      objective: "SALES",
    });
    expect(out.set_aside[0].why).toContain("barely any spend behind it");
    expect(out.set_aside[0].why).not.toContain("$49.99");
  });

  it("drops a run shorter than one learning week", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ days_active: 5 })],
      objective: "SALES",
    });
    expect(out.set_aside[0].why).toMatch(/it ran less than one learning week/);
  });

  it("counts an ad set that never delivered as nothing at all", () => {
    const out = selectPastEvidence({ pastAdSets: [adSet({ spend_cents: 0 })] });
    expect(out.count).toBe(0);
    expect(out.reliability).toBe("none");
    // Nothing delivered, so there is no "I found some and used none" to voice.
    expect(out.found_but_unused).toBe(false);
  });

  it("survives a loader that returned nothing", () => {
    expect(selectPastEvidence({ pastAdSets: null }).count).toBe(0);
    expect(selectPastEvidence({ pastAdSets: undefined }).found_but_unused).toBe(false);
  });
});

describe("what gets said out loud", () => {
  /** The owner's explicit ask: found some, used none, always voiced. */
  it("flags history that exists and is not being used", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ conversions: 2 }), adSet({ ad_set_id: "as_2", campaign_id: "c_2", days_active: 3 })],
      objective: "SALES",
    });
    expect(out.count).toBe(2);
    expect(out.used_count).toBe(0);
    expect(out.found_but_unused).toBe(true);
    expect(out.set_aside_count).toBe(2);
  });

  it("carries a cost-per-lead caveat onto a sales plan rather than dropping the row", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ event_type: "lead" })],
      objective: "SALES",
    });
    expect(out.used_count).toBe(1);
    expect(out.used[0].caveats.join(" ")).toMatch(/measured leads, not purchases/);
  });

  it("says a learning-phase death is exploration cost, not a settled number", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ killed_in_learning: true, learning_phase_exited: false })],
      objective: "SALES",
    });
    expect(out.used[0].caveats.join(" ")).toMatch(/exploration cost/);
  });
});

describe("when to ask, and when not to", () => {
  it("averages two usable campaigns measuring the same thing without asking", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet(), adSet({ ad_set_id: "as_2", campaign_id: "c_2" })],
      objective: "SALES",
    });
    expect(out.used_count).toBe(2);
    expect(out.ask_which).toBe(false);
  });

  /**
   * ⚠️ The only question worth a turn. Two usable campaigns that measured
   * different events cannot both be this campaign's comparison, and only the
   * owner knows which one it is the sequel to. Nothing narrower than this
   * should prompt a question.
   */
  it("asks when the usable campaigns measured different things", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet(), adSet({ ad_set_id: "as_2", campaign_id: "c_2", event_type: "lead" })],
      objective: "SALES",
    });
    expect(out.ask_which).toBe(true);
  });
});

describe("the owner's own pick", () => {
  const THIN = adSet({ spend_cents: 34547, conversions: 1, cost_per_event_cents: 34547, campaign_id: "c_thin" });
  const OTHER = adSet({ ad_set_id: "as_2", campaign_id: "c_other" });

  it("uses the campaign they named even when it failed every test", () => {
    const out = selectPastEvidence({
      pastAdSets: [THIN, OTHER], objective: "SALES", pinnedCampaignId: "c_thin",
    });
    expect(out.used_count).toBe(1);
    expect(out.used[0].campaign_id).toBe("c_thin");
    expect(out.used[0].owner_picked).toBe(true);
  });

  /** ⚠️ The block goes away. The warnings do NOT — a thin campaign is still thin. */
  it("keeps every reason it was thin, as caveats spoken beside the number", () => {
    const out = selectPastEvidence({
      pastAdSets: [THIN], objective: "SALES", pinnedCampaignId: "c_thin",
    });
    expect(out.used[0].caveats.join(" ")).toMatch(/1 result, too few to average/);
    // And a hand-picked thin campaign must never read as strong evidence.
    expect(out.reliability).toBe("moderate");
  });

  it("sets everything else aside and says why", () => {
    const out = selectPastEvidence({
      pastAdSets: [THIN, OTHER], objective: "SALES", pinnedCampaignId: "c_thin",
    });
    expect(out.set_aside[0].why).toBe("they picked a different campaign as the comparison");
    // A pick answers the question, so nothing is left to ask or to announce.
    expect(out.ask_which).toBe(false);
    expect(out.found_but_unused).toBe(false);
  });
});

describe("the relevance matcher's verdict", () => {
  const RELEVANCE = {
    match_quality: "partial",
    matched_ad_sets: [{ ad_set_id: "as_1", weight: 0.9, role: "cpm_ctr_only", reason: "same audience, different product" }],
    excluded_ad_sets: [{ ad_set_id: "as_2", reason: "different product line entirely" }],
  };

  it("uses what it matched and carries its reason", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet(), adSet({ ad_set_id: "as_2", campaign_id: "c_2" })],
      relevance: RELEVANCE,
      objective: "SALES",
    });
    expect(out.used_count).toBe(1);
    expect(out.used[0].ad_set_id).toBe("as_1");
    expect(out.used[0].role_limit).toMatch(/conversion rate does not/);
    expect(out.set_aside[0].why).toBe("different product line entirely");
    expect(out.matcher_ran).toBe(true);
  });

  /** An ad set the matcher never mentioned is not evidence by default. */
  it("sets aside anything the matcher did not speak for", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ ad_set_id: "as_9", campaign_id: "c_9" })],
      relevance: RELEVANCE,
      objective: "SALES",
    });
    expect(out.used_count).toBe(0);
    expect(out.set_aside[0].why).toMatch(/not the same kind of campaign/);
  });

  /** ⚠️ Relevance never overrides arithmetic — a perfect match on one sale is one sale. */
  it("still refuses a matched ad set that has no results behind it", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ conversions: 1 })],
      relevance: { matched_ad_sets: [{ ad_set_id: "as_1", weight: 1, role: "cpm_ctr_cvr", reason: "exact match" }], excluded_ad_sets: [] },
      objective: "SALES",
    });
    expect(out.used_count).toBe(0);
  });
});

describe("the intent handed to the matcher", () => {
  it("asks for the event the objective actually produces", () => {
    expect(intendedEventType("LEADS")).toBe("lead");
    expect(intendedEventType("SALES")).toBe("purchase");
    expect(intendedEventType("TRAFFIC")).toBe(null);
  });

  /**
   * ⚠️ Reads the objective rather than hardcoding PURCHASE, so a leads campaign
   * is matched against lead history, not purchase history.
   */
  it("optimizes for LEAD on a leads plan, not PURCHASE", () => {
    const intent = buildDiagnosisIntent({ product: { product_url: "https://x.com/p" }, objective: "LEADS" });
    expect(intent.planned_optimization_event).toBe("LEAD");
  });

  /** Two readers, two key names, one value — see the note on buildDiagnosisIntent. */
  it("sets the landing url under every name its two readers use", () => {
    const intent = buildDiagnosisIntent({ product: { product_url: "https://x.com/p" }, objective: "SALES" });
    expect(intent.product.landing_url).toBe("https://x.com/p");
    expect(intent.product.landing_page_url).toBe("https://x.com/p");
    expect(intent.product.product_url).toBe("https://x.com/p");
  });
});

/**
 * ## The owner's own product tag
 *
 * ⚠️ Asymmetric on purpose: the Meta import never sets `campaigns.product_id`,
 * so a tag present is a human's answer and a tag absent is worth nothing at
 * all. Reading the absence as a negative would empty the evidence pool on
 * essentially every imported account.
 */
describe("the product tag", () => {
  const PRODUCT = "prod_this";

  it("reads present, absent and elsewhere as three different answers", () => {
    expect(productVerdict({ tagged_product_id: PRODUCT }, PRODUCT)).toBe("confirmed");
    expect(productVerdict({ tagged_product_id: "prod_other" }, PRODUCT)).toBe("different_product");
    expect(productVerdict({ tagged_product_id: null }, PRODUCT)).toBe("inferred");
    // No product in scope: nothing to compare against, so nothing is claimed.
    expect(productVerdict({ tagged_product_id: PRODUCT }, null)).toBe("inferred");
  });

  it("excludes a campaign the owner linked to something else, and names it", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ tagged_product_id: "prod_other" })],
      objective: "SALES",
      productId: PRODUCT,
      productNames: new Map([["prod_other", "the Fitpad"]]),
    });
    expect(out.used_count).toBe(0);
    expect(out.set_aside[0].why).toBe("you linked that campaign to the Fitpad, not this product");
  });

  it("still excludes it when we cannot name the other product", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ tagged_product_id: "prod_other" })],
      objective: "SALES",
      productId: PRODUCT,
    });
    expect(out.set_aside[0].why).toBe("you linked that campaign to a different product");
  });

  /** ⚠️ The case that would delete the feature if read symmetrically. */
  it("keeps an untagged campaign, because 93 of 94 are untagged", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ tagged_product_id: null })],
      objective: "SALES",
      productId: PRODUCT,
    });
    expect(out.used_count).toBe(1);
    expect(out.used[0].product_match).toBe("inferred");
  });

  it("says out loud that an untagged match was read off where the ads pointed", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet()], objective: "SALES", productId: PRODUCT,
    });
    expect(out.used[0].caveats.join(" ")).toMatch(/nobody linked that campaign to a product/);
  });

  it("does not hedge a campaign the owner linked to this product", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ tagged_product_id: PRODUCT })], objective: "SALES", productId: PRODUCT,
    });
    expect(out.used[0].product_match).toBe("confirmed");
    expect(out.used[0].caveats.join(" ")).not.toMatch(/nobody linked/);
  });

  it("puts the campaign they linked ahead of one we merely matched", () => {
    const out = selectPastEvidence({
      pastAdSets: [
        adSet({ ad_set_id: "as_guess", campaign_id: "c_guess", conversions: 500 }),
        adSet({ ad_set_id: "as_linked", campaign_id: "c_linked", conversions: 60, tagged_product_id: PRODUCT }),
      ],
      objective: "SALES",
      productId: PRODUCT,
    });
    // Their word beats our inference even when the inference has more data behind it.
    expect(out.used[0].campaign_id).toBe("c_linked");
  });

  /** A tag already answers "which campaign is the comparison" — do not ask it again. */
  it("stops asking once they have linked one themselves", () => {
    const out = selectPastEvidence({
      pastAdSets: [
        adSet({ tagged_product_id: PRODUCT, campaign_objective: "Sales" }),
        adSet({ ad_set_id: "as_2", campaign_id: "c_2", campaign_objective: "Leads", event_type: "lead" }),
      ],
      objective: "SALES",
      productId: PRODUCT,
    });
    expect(out.ask_which).toBe(false);
  });
});

describe("the campaign objective", () => {
  /**
   * ⚠️ The declared objective beats whatever happened to convert. A leads
   * campaign that caught one stray purchase reads as event_type "purchase" and
   * is still a leads campaign — Meta bought it a different audience, so its
   * cost per result cannot price a sales plan.
   */
  it("catches a leads campaign wearing a purchase event type", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ campaign_objective: "Leads", event_type: "purchase" })],
      objective: "SALES",
    });
    expect(out.used[0].caveats.join(" ")).toMatch(/ran as a leads campaign and this one is sales/);
    // And it must not count as readable evidence however many results it has.
    expect(out.reliability).toBe("moderate");
  });

  it("says nothing about the objective when it matches", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ campaign_objective: "Sales" })],
      objective: "SALES",
    });
    expect(out.used[0].caveats.join(" ")).not.toMatch(/ran as a/);
    expect(out.reliability).toBe("strong");
  });

  /** Older cached rows predate the field, so the measured event is the fallback. */
  it("falls back to what was measured when the objective is unknown", () => {
    const out = selectPastEvidence({
      pastAdSets: [adSet({ campaign_objective: null, event_type: "lead" })],
      objective: "SALES",
    });
    expect(out.used[0].caveats.join(" ")).toMatch(/measured leads, not purchases/);
  });
});

describe("the picker", () => {
  it("offers one row per campaign, not one per ad set", () => {
    // Candidates are only built when the picker is going up, so this is the shape that
    // raises it: usable campaigns measuring different things, which only the owner can
    // choose between. See "a set-aside campaign carries no figures at all".
    const out = selectPastEvidence({
      pastAdSets: [
        adSet({ ad_set_id: "as_1", campaign_id: "c_1", conversions: 10, spend_cents: 10000 }),
        adSet({ ad_set_id: "as_2", campaign_id: "c_1", conversions: 5, spend_cents: 5000 }),
        adSet({ ad_set_id: "as_3", campaign_id: "c_2", event_type: "lead", cost_per_event_cents: 500 }),
      ],
      objective: "SALES",
    });
    expect(out.ask_which, "the picker has to be going up").toBe(true);
    const candidates = out.candidates;
    expect(candidates).toHaveLength(2);
    const rolled = candidates.find((c) => c.id === "c_1");
    expect(rolled.spend).toBe(15000);
    expect(rolled.detail).toContain("15 purchases");
  });

  it("gives each row enough to answer with", () => {
    const [row] = pickerCandidates([{
      campaign_id: "c_1", campaign_name: "Summer", spend_cents: 20000,
      conversions: 10, event_type: "lead", days_active: 14,
    }]);
    expect(row.detail).toBe("10 leads · 14 days · $20 each");
  });
});

/**
 * ⚠️ EACH CAMPAIGN IS INDEPENDENT AND AVERAGING THEM IS A LIE (owner call 2026-09-21).
 *
 * Live, campaign `deb4c21d`: two campaigns were correctly set aside — one lead at
 * $345.47, five leads on $24.71 — and the record priced the plan on the $94.12 category
 * benchmark exactly as it should have. Blot then told the owner the goal was **$61.70,
 * "what your own recent ads actually paid across 6 results"**. That is
 * ($345.47 + $24.71) / 6: a campaign that got one lead blended with one that spent
 * twenty-four dollars, presented as measured fact. The blend describes neither campaign,
 * and no campaign anyone could run.
 *
 * The fix is not an instruction. A figure a model cannot see is a figure it cannot quote.
 */
describe("a set-aside campaign carries no figures at all", () => {
  const two = [
    adSet({ ad_set_id: "a1", campaign_id: "c1", campaign_name: "Prospecting", spend_cents: 34547, conversions: 1, cost_per_event_cents: 34547, event_type: "lead" }),
    adSet({ ad_set_id: "a2", campaign_id: "c2", campaign_name: "Managed", spend_cents: 2471, conversions: 5, cost_per_event_cents: 494, event_type: "lead" }),
  ];
  const out = () => selectPastEvidence({ pastAdSets: two, objective: "LEADS" });

  it("sets both aside and keeps their names and reasons", () => {
    const { set_aside: aside, used_count: used } = out();
    expect(used).toBe(0);
    expect(aside.map((a) => a.campaign).sort()).toEqual(["Managed", "Prospecting"]);
    expect(aside.every((a) => a.why)).toBe(true);
  });

  // The numerator and the denominator, gone: spend, results and cost per result.
  it("hands over neither the money nor the count", () => {
    for (const entry of out().set_aside) {
      for (const key of ["spend_cents", "spend_display", "conversions", "cost_per_result_display"]) {
        expect(entry[key], `${entry.campaign}.${key}`).toBeUndefined();
      }
      expect(JSON.stringify(entry), entry.campaign).not.toMatch(/\d+(\.\d+)? ?(results?|leads?|purchases?)|\$/);
    }
  });

  /**
   * ⚠️ THE PICKER'S OWN ROWS ARE COST DATA TOO. Each carries "1 lead · 33 days · $345.47
   * each", which is right on a card the owner is choosing from and is a loose cost sitting
   * in the prompt on every turn that is not asking one.
   */
  /**
   * ⚠️ AND NO ACCOUNT-WIDE SPEND TOTAL EITHER — it was the surviving half of the division.
   * Live 2026-09-22, after the per-campaign figures had already gone: "they spent $370
   * total and were both killed in learning with 6 results between them." $370.18 from
   * here, 6 from delivery, one sentence apart, $61.70 between them.
   */
  it("keeps no account-wide spend total to divide by the result count", () => {
    const out2 = out();
    expect(out2.total_spend_display).toBeUndefined();
    // What it was actually needed for survives: they are not a first-timer.
    expect(out2.count).toBe(2);
    expect(out2.reliability).toBe("thin");
  });

  it("offers no candidate rows when nobody is being asked to choose", () => {
    expect(out().ask_which).toBe(false);
    expect(out().candidates).toEqual([]);
  });
});
