import { describe, it, expect } from "vitest";
import { buildFunnelVsPlan } from "../funnelVsPlan";

/**
 * Every fixture here is a REAL read, with its real numbers, chosen because prose got it wrong.
 * Cost per link click is `CPM / 1000 / CTR` and nothing on the fact sheet multiplied it, so Blot
 * argued it in words and landed differently three times on three campaigns:
 *
 *   read 1  "the click rate more than compensates"            → RIGHT
 *   read 7  "not what's breaking this"                         → WRONG, sent the owner at their page
 *   read 2  "delivery metrics are solid"                       → never attempted
 *
 * These pin the arithmetic that settles it, and the volume gates that stop it inventing a finding
 * on data too thin to carry one.
 */
// The cited bands from live plan 2e25b242 — strings, cpm in DOLLARS, click in PERCENT.
const BANDS = [{ metric: "cpm", low: "12", high: "28" }, { metric: "click", low: "0.8", high: "2" }];
const PLAN = { commitment: { goal_cost_per_result_cents: 6170 } };

const facts = (spendCents, impressions, linkClicks, results, cpaCents = null, extra = {}) => ({
  economics: { spend_cents: spendCents, results, cpa_cents: cpaCents },
  campaign: { impressions },
  funnel: { stages: [{ key: "clicks", count: linkClicks }] },
  snapshots: { window: { cpm_cents: Math.round((spendCents / impressions) * 1000) } },
  ...extra,
});

/** The same, plus the outbound count Meta reports alongside link clicks, and its destination. */
const withOutbound = (spendCents, impressions, linkClicks, outboundClicks, results = 0, destCode = null) => {
  const f = facts(spendCents, impressions, linkClicks, results);
  f.snapshots.window.outbound_clicks = outboundClicks;
  if (destCode) f.optimization = { destination_code: destCode, destination: destCode === "ON_AD" ? "On Ad" : "Website" };
  return f;
};

describe("funnel_vs_plan — what traffic costs, before anyone has a theory", () => {
  it("prices a click with ZERO results, which is where 8 of 9 real reads sat", () => {
    // Read 7: $329.91 bought 2,101 impressions and 60 link clicks, and ONE lead. Blot called
    // delivery "genuinely good", named the $157 CPM, dismissed it, and blamed the landing page.
    const r = buildFunnelVsPlan(facts(32991, 2101, 60, 0), PLAN, BANDS);
    expect(r.cost_per_click.readable).toBe(true);
    expect(r.cost_per_click.actual_cents).toBe(550); // $5.50 a click
    expect(r.cost_per_click.planned_cents).toBe(143); // $1.43 at a $20 CPM and a 1.4% click rate
    expect(r.cost_per_click.ratio).toBe(3.85);
    expect(r.cost_per_click.cpm.position).toBe("above");
    // ⚠️ AND THE CLICK RATE WAS GENUINELY GOOD — which is exactly why prose lost. Only the
    // combined ratio says which way the two multiplied out.
    expect(r.cost_per_click.click_rate.position).toBe("above");
    // Nothing to price a result with, and it says so instead of guessing.
    expect(r.cost_per_result.readable).toBe(false);
    expect(r.cost_per_result.not_readable_reason).toContain("need 10+");
  });

  it("confirms a high CPM the click rate really does pay for", () => {
    // Read 1: €19.39 CPM against a €12-28 band, but a 3.2% click rate. Blot said the click rate
    // more than compensates. It was RIGHT, and a block that flagged every high CPM as a finding
    // would have overruled a correct read.
    const r = buildFunnelVsPlan(facts(9277, 4784, 153, 0), PLAN, BANDS);
    expect(r.cost_per_click.actual_cents).toBe(61); // €0.61
    expect(r.cost_per_click.ratio).toBe(0.43); // cheaper than planned, not dearer
    expect(r.cost_per_click.click_rate.position).toBe("above");
  });

  it("isolates the cause with exact counterfactuals, not an apportionment", () => {
    // 22 purchases at $38.41, against a $61.70 goal: already under. The counterfactuals still say
    // which term is carrying it, and each is exact — one term moved to plan, the rest left alone.
    const r = buildFunnelVsPlan(facts(84494, 35968, 461, 22, 3841), PLAN, BANDS);
    expect(r.cost_per_result.readable).toBe(true);
    expect(r.cost_per_result.ratio_to_goal).toBe(0.62);
    // $38.41 x (planned $20 CPM / actual $23.49) = $32.70
    expect(r.cost_per_result.if_cpm_at_plan_cents).toBe(3270);
    // $38.41 x (actual 1.28% / planned 1.4%) = $35.12 — a WORSE click rate than plan would have
    // cost more, so moving it to plan brings the cost down.
    expect(r.cost_per_result.if_click_rate_at_plan_cents).toBe(3512);
    expect(r.cost_per_result.if_both_at_plan_cents).toBe(2990);
    // Both on plan lands under the goal, so the funnel below the click is NOT the problem.
    expect(r.cost_per_result.after_click_is_the_gap).toBe(false);
  });

  it("says the leak is below the click only when the arithmetic forces it", () => {
    // Delivery exactly on plan and a result still costs 3x the goal: there is nowhere else for it
    // to come from. This is the inference that needs no benchmark at all.
    // $2,160 over 108,000 impressions is a $20 CPM; 1,512 link clicks is 1.4% — both exactly the
    // planned midpoints. 12 results off that spend is $180 each.
    const onPlan = facts(216000, 108000, 1512, 12, 18000);
    const r = buildFunnelVsPlan(onPlan, PLAN, BANDS);
    expect(r.cost_per_click.ratio).toBe(1);
    expect(r.cost_per_result.if_both_at_plan_cents).toBe(18000);
    expect(r.cost_per_result.after_click_is_the_gap).toBe(true);
  });

  it("refuses to price a click on delivery too thin to carry the read", () => {
    // A ratio off 6 clicks is noise wearing a decimal point, and the whole value of this block is
    // that it never manufactures a finding — same rule as MIN_STAGE_VOLUME on the funnel.
    const thin = buildFunnelVsPlan(facts(4000, 400, 6, 0), PLAN, BANDS);
    expect(thin.cost_per_click.readable).toBe(false);
    expect(thin.cost_per_click.not_readable_reason).toContain("400 impressions");
    const fewClicks = buildFunnelVsPlan(facts(4000, 4000, 6, 0), PLAN, BANDS);
    expect(fewClicks.cost_per_click.not_readable_reason).toContain("6 link clicks");
  });

  it("falls back to the analyzer's own ranges for an imported campaign, and says so", () => {
    // Two of the three campaigns ever analysed were imported: no plan, no bands. Gating this on a
    // Blot-built plan would switch it off for exactly the campaigns a new owner arrives with.
    // ⚠️ benchmarks.metrics keeps CPM in CENTS while expected_bands keeps it in DOLLARS.
    const withIndustry = facts(84494, 35968, 461, 22, 3841, {
      benchmarks: { metrics: [{ key: "cpm", low: 650, high: 1400 }, { key: "ctr", low: 0.6, high: 1.8 }] },
    });
    const r = buildFunnelVsPlan(withIndustry, null, null);
    expect(r.basis).toBe("industry_estimate");
    // $10.25 mid CPM at a 1.2% mid click rate = $0.85 a click, against the $1.83 actually paid.
    expect(r.cost_per_click.planned_cents).toBe(85);
    expect(r.cost_per_click.actual_cents).toBe(183);
    expect(r.cost_per_click.ratio).toBe(2.15);
    expect(r.cost_per_click.cpm.position).toBe("above");
    // No plan means no goal, so the result half grades against nothing and does not pretend to.
    expect(r.cost_per_result.goal_cents).toBeNull();
    expect(r.cost_per_result.ratio_to_goal).toBeNull();
  });

  it("returns null when there is nothing to compare against at all", () => {
    expect(buildFunnelVsPlan(facts(4000, 4000, 40, 0), null, null)).toBeNull();
    expect(buildFunnelVsPlan({}, null, null)).toBeNull();
  });

  it("does not string-concatenate a band that arrived as text", () => {
    // The live rows store low/high as strings. Without Number() the planned click price becomes
    // nonsense rather than throwing, which is the kind of wrong that ships.
    const strings = buildFunnelVsPlan(facts(32991, 2101, 60, 0), PLAN, BANDS);
    const numbers = buildFunnelVsPlan(facts(32991, 2101, 60, 0), PLAN, [
      { metric: "cpm", low: 12, high: 28 }, { metric: "click", low: 0.8, high: 2 },
    ]);
    expect(strings.cost_per_click.planned_cents).toBe(numbers.cost_per_click.planned_cents);
  });
});

/**
 * ⚠️ META REPORTS THREE CLICK COUNTS AND THIS FILE ONCE CLAIMED IT REPORTED ONE. The header said
 * "click-through rate means clicks per impression everywhere" and that is false: ALL clicks, LINK
 * clicks and OUTBOUND clicks are three different numbers. The plan's band is outbound by
 * DECLARATION (funnelTaxonomy.constants: "Click-through rate (outbound)", `outbound_click is
 * Meta-native`) and the analyzer was comparing the funnel's LINK rate to it.
 *
 * Every number below is measured, from campaign 120253209543730310: $723.54 over 36,048 impressions,
 * 357 link clicks, 216 outbound. Across the whole account link clicks ran 19%, 61% and 65% above
 * outbound on three campaigns and matched EXACTLY on five.
 */
describe("which click the band is about", () => {
  it("flips a verdict that link clicks got wrong", () => {
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 216), PLAN, BANDS);
    expect(r.cost_per_click.measured_as).toBe("outbound_clicks");
    // 216 / 36,048 = 0.6%, under the band's 0.8% floor. On link clicks it is 0.99% and IN RANGE —
    // so Blot would have called the click rate fine and gone looking for the problem elsewhere,
    // which is the exact failure this whole block exists to prevent.
    expect(r.cost_per_click.click_rate.actual_pct).toBe(0.6);
    expect(r.cost_per_click.click_rate.position).toBe("below");
    // And the click is priced on the same count the rate uses: $723.54 / 216, not / 357.
    expect(r.cost_per_click.actual_cents).toBe(335);
    expect(r.cost_per_click.ratio).toBe(2.34); // not the 1.42 link clicks implied
    // 39% clicked the link and never arrived — a finding in its own right.
    expect(r.cost_per_click.clicked_but_did_not_arrive_pct).toBe(39);
  });

  it("does not apply an outbound band to a destination that lives on Meta", () => {
    // An Instant Form takes link clicks while NOBODY EVER LEAVES META, so outbound is a measured 0
    // on a perfectly healthy campaign. Reporting "below range" there would be pure fiction.
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 0), PLAN, BANDS);
    expect(r.cost_per_click.band_applies).toBe(false);
    expect(r.cost_per_click.band_not_applicable_reason).toContain("on Meta");
    // It still prices the click we DO have, on link clicks, and says so.
    expect(r.cost_per_click.measured_as).toBe("link_clicks");
    expect(r.cost_per_click.actual_cents).toBe(203); // $723.54 / 357
    expect(r.cost_per_click.readable).toBe(true);
  });

  it("agrees with itself when the two counts agree, which is most campaigns", () => {
    // Five of eight campaigns had link === outbound exactly. Nothing should move on those.
    const same = buildFunnelVsPlan(withOutbound(82044, 103596, 9000, 9000), PLAN, BANDS);
    const linkOnly = buildFunnelVsPlan(facts(82044, 103596, 9000, 0), PLAN, BANDS);
    expect(same.cost_per_click.actual_cents).toBe(linkOnly.cost_per_click.actual_cents);
    expect(same.cost_per_click.click_rate.actual_pct).toBe(linkOnly.cost_per_click.click_rate.actual_pct);
    expect(same.cost_per_click.clicked_but_did_not_arrive_pct).toBeNull();
    expect(same.cost_per_click.band_applies).toBe(true);
  });

  it("falls back to link clicks when Meta reported no outbound at all", () => {
    // ⚠️ NULL IS NOT ZERO. Older rows and imported campaigns carry no outbound figure, and treating
    // that as "nobody left" would call every one of them an on-Meta destination.
    const r = buildFunnelVsPlan(facts(72354, 36048, 357, 0), PLAN, BANDS);
    expect(r.cost_per_click.measured_as).toBe("link_clicks");
    expect(r.cost_per_click.band_applies).toBe(true);
    expect(r.cost_per_click.outbound_clicks).toBeNull();
    expect(r.cost_per_click.click_rate.actual_pct).toBe(0.99);
  });

  it("refuses to read a rate off too few outbound clicks", () => {
    // The volume gate moves to the count being used, or a 12-outbound-click ratio ships as fact.
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 12), PLAN, BANDS);
    expect(r.cost_per_click.readable).toBe(false);
    expect(r.cost_per_click.not_readable_reason).toContain("12 outbound clicks");
  });
});

/**
 * ⚠️ ZERO ARRIVALS HAS TWO OPPOSITE MEANINGS AND THE COUNTS CANNOT TELL THEM APART. A normal Instant
 * Form takes link clicks while nobody was ever meant to leave Meta. A website nobody reached is a
 * dead link, a redirect loop or a down server — one of the most valuable findings Blot can produce.
 * The first version of this fix inferred the destination from the counts, which filed the second case
 * as the first, silently, every time. Meta reports `destination_type` per ad set; that is the answer.
 */
describe("an Instant Form is not a broken website", () => {
  it("raises a broken destination when Meta says WEBSITE and nobody arrived", () => {
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 0, 0, "WEBSITE"), PLAN, BANDS);
    expect(r.cost_per_click.nobody_reached_the_destination).toMatchObject({ link_clicks: 357, outbound_clicks: 0, destination: "WEBSITE" });
    expect(r.cost_per_click.nobody_reached_the_destination.why_it_matters).toContain("broken destination");
    // ⚠️ AND IT IS NOT FILED AS AN ON-META DESTINATION, which is what suppressed it before.
    expect(r.cost_per_click.band_applies).toBe(true);
    expect(r.cost_per_click.destination_confirmed).toBe(true);
  });

  it("stays quiet on the same counts when Meta says the destination is the ad itself", () => {
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 0, 0, "ON_AD"), PLAN, BANDS);
    expect(r.cost_per_click.nobody_reached_the_destination).toBeUndefined();
    expect(r.cost_per_click.band_applies).toBe(false);
    expect(r.cost_per_click.band_not_applicable_reason).toContain("ON_AD");
    expect(r.cost_per_click.measured_as).toBe("link_clicks");
  });

  it("says the destination is unconfirmed when Meta reported none", () => {
    // Falls back to the count-based guess — right more often than not — but never asserts it.
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 0), PLAN, BANDS);
    expect(r.cost_per_click.destination_confirmed).toBe(false);
    expect(r.cost_per_click.band_applies).toBe(false);
    expect(r.cost_per_click.band_not_applicable_reason).toContain("inferred, not confirmed");
    // ⚠️ And it does NOT claim a broken website off an unconfirmed destination.
    expect(r.cost_per_click.nobody_reached_the_destination).toBeUndefined();
  });

  it("does not cry broken over a handful of clicks", () => {
    // 5 link clicks and no arrivals is noise, not a dead server. Same floor as every other read here.
    const r = buildFunnelVsPlan(withOutbound(4000, 4000, 5, 0, 0, "WEBSITE"), PLAN, BANDS);
    expect(r.cost_per_click.nobody_reached_the_destination).toBeUndefined();
  });

  it("keeps grading a website campaign that IS delivering arrivals", () => {
    const r = buildFunnelVsPlan(withOutbound(72354, 36048, 357, 216, 0, "WEBSITE"), PLAN, BANDS);
    expect(r.cost_per_click.nobody_reached_the_destination).toBeUndefined();
    expect(r.cost_per_click.measured_as).toBe("outbound_clicks");
    expect(r.cost_per_click.click_rate.position).toBe("below");
    expect(r.cost_per_click.destination_confirmed).toBe(true);
  });
});
