/**
 * Where the gap between what a result costs and what it was supposed to cost actually comes from.
 *
 * ⚠️ THIS EXISTS BECAUSE BLOT ARGUES THE MULTIPLICATION IN PROSE AND GETS IT WRONG ABOUT HALF THE
 * TIME. Cost per link click is `CPM ÷ 1000 ÷ CTR`, and nothing on the fact sheet does that sum, so
 * the read reasons about it verbally. Measured across every analysis ever written (2026-09-21):
 *
 *   read 1  "CPM is running high at €19.39 … but the click rate more than compensates"
 *           → €0.61 a click against a €1.08 benchmark. RIGHT.
 *   read 7  "high at $157 … but that's expected for a narrow audience, and it's not what's
 *           breaking this" → $5.49 a click against $2.21. WRONG, and it sent the owner off to
 *           rebuild a landing page that was never the problem.
 *   read 2  "Delivery metrics are solid … a 1.28% link click rate that sits right in range"
 *           → $1.83 a click against $0.85, on the highest-spend campaign in the account.
 *           NEVER ATTEMPTED.
 *
 * Three reads, three outcomes, and no way for the owner to tell which one they got. One row of
 * arithmetic answers all three.
 *
 * ## Why counterfactuals and not a share of the gap
 *
 * The identity is multiplicative — `cost_per_result = (CPM/1000) / (CTR × after_click_rate)` — so
 * apportioning a gap across its terms is order-dependent, and the dollar figures from a log-space
 * apportionment do not sum back to the gap without a fudge. A per-term COUNTERFACTUAL needs no
 * apportionment and is exact: hold everything else where it actually is, move one term to plan,
 * recompute. "If it cost what we planned to be seen, a lead would be $12 instead of $94" is both
 * arithmetically true and the sentence an owner can act on.
 *
 * ## Why only CPM and click rate are compared to the plan
 *
 * ⚠️ THE PLAN'S BAND DENOMINATORS ARE DOCUMENTED ONLY IN THEIR CITED SOURCE PROSE, NOT IN THE
 * SCHEMA. `expected_bands` carries `metric: "purchase", display_name: "Purchase rate"` and nothing
 * that says purchases per WHAT — while `objectiveProfiles` defines the campaign's own purchase rate
 * as purchases per CHECKOUT. Benchmark publishers almost always mean per session or per click. So
 * mapping those two to each other would compare a rate to a different rate and produce a confident
 * wrong attribution, which is worse than no attribution at all.
 *
 * CPM has no denominator to get wrong. ⚠️ CLICK-THROUGH RATE DOES, AND THIS FILE ORIGINALLY SAID IT
 * DID NOT — "click-through rate means clicks per impression everywhere" was wrong, and it shipped.
 * Meta reports three: ALL clicks (reactions, comments, profile taps included), LINK clicks (someone
 * clicked the link), and OUTBOUND clicks (someone actually left Meta and reached the site). The plan's
 * band is outbound by DECLARATION — funnelTaxonomy.constants names it "Click-through rate
 * (outbound)" and its `requires` entry says `outbound_click is Meta-native` — while this compared the
 * funnel's LINK-click rate against it, because the analyzer carried no outbound figure at all.
 *
 * Measured across every campaign in the account (2026-09-21), link clicks ran 19%, 61% and 65% above
 * outbound on three campaigns and matched EXACTLY on five. It changed a verdict: a 36,048-impression
 * campaign read 0.99% and "in_range" on link clicks where its outbound rate was 0.60%, below the
 * band's 0.8% floor. And it fed the counterfactuals below, which are exact arithmetic — exact
 * arithmetic on a mismatched denominator is still wrong.
 *
 * ⚠️ THE FIX IS NOT "ALWAYS USE OUTBOUND". A campaign pointing at an on-Meta destination (an Instant
 * Form) collects link clicks while NOBODY EVER LEAVES META, so its outbound count is 0 on a perfectly
 * healthy campaign and an outbound band does not describe it. The destination is inferred from the
 * data rather than a plan field, so it also works on the imported campaigns that are most of the book:
 * outbound at 0 with real link clicks IS an on-Meta destination. `measured_as` says which denominator
 * a comparison used and `band_applies` says whether the band describes this campaign at all. Everything below the click is handled as a RESIDUAL —
 * `if_both_at_plan_cents` puts CPM and CTR on plan and asks whether the cost is then acceptable.
 * If it still is not, the leak is below the click, and that inference needs no band at all.
 *
 * Pure. Attached onto `facts` by analyzeCampaign (gatherFacts stays synchronous and plan-free).
 */

import { MIN_IMPRESSIONS, MIN_CLICKS, MIN_CONVERSIONS_FOR_ECON } from "./gatherFacts";

/**
 * Destinations where NOBODY EVER LEAVES META, so there is no outbound click to compare against the
 * plan's outbound band. Meta's own `destination_type` enum, raw.
 *
 * ⚠️ NOT A CATCH-ALL. A code absent from this set is not assumed off-Meta either — `UNDEFINED` and
 * anything unrecognised leave the destination UNKNOWN, and the read falls back to inference while
 * saying the destination is unconfirmed. Guessing in either direction is what this set exists to stop.
 */
const ON_META_DESTINATIONS = new Set([
  "ON_AD",            // Instant Form, the common one on LEADS
  "ON_POST", "ON_EVENT", "ON_VIDEO", "ON_PAGE",
  "MESSENGER", "WHATSAPP", "INSTAGRAM_DIRECT",
  "FACEBOOK", "INSTAGRAM_PROFILE", "INSTAGRAM_PROFILE_AND_SHOP",
  "SHOP_AUTOMATIC",
]);

/** A band's low/mid/high, in the unit the band declares. */
function band(bands, metric) {
  const b = (Array.isArray(bands) ? bands : []).find((x) => x?.metric === metric);
  if (!b) return null;
  // ⚠️ THE VALUES ARRIVE AS STRINGS, AND cpm IS IN DOLLARS WHILE click IS A PERCENT. Verified on
  // live plan 2e25b242: `{low: "12", high: "28"}` for cpm and `{low: "0.8", high: "2"}` for click.
  // A missing Number() here silently string-concatenates in the arithmetic below.
  const low = Number(b.low);
  const high = Number(b.high);
  if (!(low > 0 && high > 0)) return null;
  const mid = Number(b.mid) > 0 ? Number(b.mid) : (low + high) / 2;
  return { low, mid, high };
}

/**
 * The analyzer's own sourced ranges, in the units `band()` returns (cpm in DOLLARS, ctr in
 * percent) so the arithmetic below is unit-blind to where a band came from.
 *
 * ⚠️ `benchmarks.metrics` KEEPS CPM IN CENTS while `expected_bands` keeps it in dollars. Mixing the
 * two without this conversion silently prices a click a hundredfold wrong.
 */
function industryBands(facts) {
  const metrics = facts?.benchmarks?.metrics || [];
  const pick = (key) => {
    const m = metrics.find((x) => x?.key === key);
    return m && Number(m.low) > 0 && Number(m.high) > 0 ? { low: Number(m.low), high: Number(m.high) } : null;
  };
  const cpmCents = pick("cpm");
  const ctr = pick("ctr");
  const withMid = (b) => (b ? { ...b, mid: (b.low + b.high) / 2 } : null);
  return {
    cpm: cpmCents ? withMid({ low: cpmCents.low / 100, high: cpmCents.high / 100 }) : null,
    ctr: withMid(ctr),
  };
}

const position = (value, b) => (value == null || !b ? null : value < b.low ? "below" : value > b.high ? "above" : "in_range");
const cents = (n) => (Number.isFinite(n) ? Math.round(n) : null);
const round2 = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : null);

/**
 * @param {Object} facts - gatherFacts output
 * @param {Object|null} plan - buildPlanSummary output (for the goal) — bands come from planData
 * @param {Array|null} expectedBands - plan_data.hypothesis.expected_bands
 * @returns {Object|null} null when there is nothing to compare against
 */
export function buildFunnelVsPlan(facts, plan, expectedBands) {
  let cpmBand = band(expectedBands, "cpm");
  let ctrBand = band(expectedBands, "click");
  let basis = cpmBand || ctrBand ? "plan_expected_bands" : null;
  /**
   * ⚠️ AN IMPORTED CAMPAIGN HAS NO PLAN AND THEREFORE NO BANDS — AND THAT IS MOST OF THE BOOK.
   * Two of the three campaigns ever analysed were imported, so gating this whole block on a
   * Blot-built plan would switch off the one finding it exists for on exactly the campaigns a new
   * owner brings with them. The analyzer already resolves a sourced industry CPM/CTR range for
   * every campaign (`facts.benchmarks`), so fall back to it and SAY SO — `basis` is what lets the
   * read weigh a cited category estimate differently from this plan's own committed bands.
   */
  if (!cpmBand && !ctrBand) {
    const fromIndustry = industryBands(facts);
    cpmBand = fromIndustry.cpm;
    ctrBand = fromIndustry.ctr;
    if (cpmBand || ctrBand) basis = "industry_estimate";
  }
  const goalCents = plan?.commitment?.goal_cost_per_result_cents ?? null;
  // Nothing planned to compare against, and no goal either → this block would say nothing.
  if (!cpmBand && !ctrBand && !goalCents) return null;

  const spend = facts?.economics?.spend_cents ?? null;
  const impressions = facts?.campaign?.impressions ?? 0;
  const results = facts?.economics?.results ?? 0;
  // ⚠️ LINK clicks, from the funnel's own Clicks stage — `campaign.clicks` counts reactions,
  // comments and profile taps, none of which ever open the page, so pricing a click with it
  // understates what traffic costs on exactly the campaigns that got engagement.
  const clickStage = (facts?.funnel?.stages || []).find((s) => s.key === "clicks");
  const linkClicks = clickStage?.count ?? null;
  const outboundClicks = facts?.snapshots?.window?.outbound_clicks ?? null;

  /**
   * Which click the band is actually about. Outbound when we have it, because that is what the band
   * is stated in. Link clicks when Meta reported no outbound at all (older rows), or when the ad's
   * destination lives on Meta — there the band describes nothing and the honest move is to price the
   * click we DO have and say the band is not applicable rather than report a false "below range".
   *
   * ⚠️ META'S OWN `destination_type` DECIDES THIS, NOT THE COUNTS. Zero outbound clicks against
   * healthy link clicks has two opposite meanings: a NORMAL Instant Form, where nobody was ever
   * meant to leave, or a WEBSITE NOBODY REACHED — a dead link, a redirect loop, a down server. That
   * second one is among the most valuable findings Blot can produce, and inferring the destination
   * from the counts alone would file it as "nothing to see here" every single time.
   *
   * Only when the destination is genuinely unknown (no `destination_code`, an unrecognised value,
   * or ad sets pointing different places) does it fall back to the count-based guess, and then it
   * says the destination is unconfirmed instead of asserting either reading.
   */
  const destCode = facts?.optimization?.destination_code || null;
  const destinationKnown = !!destCode && (ON_META_DESTINATIONS.has(destCode) || destCode === "WEBSITE" || destCode === "APP");
  const noArrivals = outboundClicks === 0 && (linkClicks || 0) >= MIN_CLICKS;
  const onMetaDestination = destinationKnown
    ? ON_META_DESTINATIONS.has(destCode)
    // Unknown destination: the old guess, which is right far more often than not but must say so.
    : outboundClicks === 0 && (linkClicks || 0) > 0;
  /**
   * ⚠️ PEOPLE CLICKED AND NOBODY ARRIVED, ON A DESTINATION META SAYS IS A WEBSITE. Not a band
   * comparison and not a rate — a broken destination, and it outranks everything else in this block.
   */
  const websiteWithNoArrivals = destinationKnown && !ON_META_DESTINATIONS.has(destCode) && noArrivals;
  const useOutbound = outboundClicks != null && !onMetaDestination;
  const clicksForBand = useOutbound ? outboundClicks : linkClicks;
  const measuredAs = useOutbound ? "outbound_clicks" : "link_clicks";
  // How many people clicked the link and never arrived. A finding in its own right: on an on-Meta
  // destination it is all of them BY DESIGN, and on a website campaign it is leakage worth naming.
  const clickedButDidNotArrivePct = outboundClicks != null && linkClicks > 0 && outboundClicks < linkClicks
    ? Math.round(((linkClicks - outboundClicks) / linkClicks) * 100)
    : null;

  const cpmActual = facts?.snapshots?.window?.cpm_cents
    ?? (impressions > 0 && spend != null ? cents((spend / impressions) * 1000) : null);
  const ctrActual = impressions > 0 && clicksForBand != null ? round2((clicksForBand / impressions) * 100) : null;

  // ── What traffic costs, readable with ZERO results ──────────────────────────
  // This is the half that was fumbled in three of the reads above, and it needs only impressions
  // and clicks — so it lands on the eight-in-nine campaigns that never reached enough results to
  // price one at all.
  // ⚠️ GATED AND PRICED ON THE SAME COUNT THE RATE USES, or the ratio compares a cost per link click
  // to a planned cost per outbound click and reads 61% cheap on a campaign losing people at the door.
  const enoughDelivery = impressions >= MIN_IMPRESSIONS && (clicksForBand || 0) >= MIN_CLICKS;
  const actualPerClick = enoughDelivery && clicksForBand > 0 && spend != null ? cents(spend / clicksForBand) : null;
  const plannedPerClick = cpmBand && ctrBand ? cents((cpmBand.mid * 100) / 1000 / (ctrBand.mid / 100)) : null;

  const perClick = {
    // ⚠️ WHICH CLICK EVERY NUMBER BELOW IS ABOUT. Without this the read cannot tell an owner whether
    // "$5.50 a click" means a click on the link or a person who reached the site.
    measured_as: measuredAs,
    // False when the campaign's destination lives on Meta, so an outbound band describes nothing.
    band_applies: !onMetaDestination,
    ...(onMetaDestination ? {
      band_not_applicable_reason: destinationKnown
        ? `Meta reports this campaign's destination as ${destCode}, which is on Meta, so nobody leaves Meta and there are no outbound clicks to compare against the plan's outbound band`
        : "there are no outbound clicks against real link clicks, which usually means the destination is on Meta (an Instant Form or similar) — but Meta did not report a destination for this campaign, so that is inferred, not confirmed",
    } : {}),
    // What Meta says the destination is, so the read never has to guess at it in prose.
    destination: facts?.optimization?.destination || null,
    destination_confirmed: destinationKnown,
    /**
     * ⚠️ THE FINDING THAT OUTRANKS EVERY OTHER LINE IN THIS BLOCK. Meta says the destination is a
     * website, people clicked the link, and NOT ONE of them arrived. That is a broken link, a
     * redirect loop or a down server, and no CPM or click-rate reading matters until it is fixed.
     */
    ...(websiteWithNoArrivals ? {
      nobody_reached_the_destination: {
        link_clicks: linkClicks,
        outbound_clicks: 0,
        destination: destCode,
        why_it_matters: `Meta reports the destination as ${destCode}, ${linkClicks} people clicked the link, and none of them arrived. That is a broken destination, not a creative or audience problem, and every other number here is moot until it is fixed.`,
      },
    } : {}),
    link_clicks: linkClicks,
    outbound_clicks: outboundClicks,
    clicked_but_did_not_arrive_pct: clickedButDidNotArrivePct,
    readable: !!actualPerClick,
    ...(actualPerClick ? {} : {
      not_readable_reason: impressions < MIN_IMPRESSIONS
        ? `only ${impressions} impressions (need ${MIN_IMPRESSIONS}+)`
        : `only ${clicksForBand || 0} ${useOutbound ? "outbound" : "link"} clicks (need ${MIN_CLICKS}+)`,
    }),
    actual_cents: actualPerClick,
    planned_cents: plannedPerClick,
    ratio: actualPerClick && plannedPerClick ? round2(actualPerClick / plannedPerClick) : null,
    cpm: cpmActual == null ? null : {
      actual_cents: cpmActual,
      planned_low_cents: cpmBand ? cents(cpmBand.low * 100) : null,
      planned_high_cents: cpmBand ? cents(cpmBand.high * 100) : null,
      position: cpmBand ? position(cpmActual / 100, cpmBand) : null,
    },
    click_rate: ctrActual == null ? null : {
      actual_pct: ctrActual,
      planned_low_pct: ctrBand?.low ?? null,
      planned_high_pct: ctrBand?.high ?? null,
      position: position(ctrActual, ctrBand),
    },
  };

  // ── What a result costs against the goal, and which term owns the gap ───────
  const actualPerResult = facts?.economics?.cpa_cents ?? null;
  // Each counterfactual moves ONE term to its planned midpoint and leaves the rest where they are.
  // Exact arithmetic on the identity, so these need no apportionment and cannot double-count.
  const scaleCpm = cpmBand && cpmActual > 0 ? (cpmBand.mid * 100) / cpmActual : null;
  const scaleCtr = ctrBand && ctrActual > 0 ? ctrActual / ctrBand.mid : null;
  const ifCpm = actualPerResult != null && scaleCpm ? cents(actualPerResult * scaleCpm) : null;
  const ifCtr = actualPerResult != null && scaleCtr ? cents(actualPerResult * scaleCtr) : null;
  const ifBoth = actualPerResult != null && scaleCpm && scaleCtr ? cents(actualPerResult * scaleCpm * scaleCtr) : null;

  const perResult = {
    readable: results >= MIN_CONVERSIONS_FOR_ECON && actualPerResult != null,
    ...(results >= MIN_CONVERSIONS_FOR_ECON ? {} : {
      not_readable_reason: `only ${results} result${results === 1 ? "" : "s"} (need ${MIN_CONVERSIONS_FOR_ECON}+ to price one)`,
    }),
    actual_cents: actualPerResult,
    goal_cents: goalCents,
    ratio_to_goal: actualPerResult != null && goalCents ? round2(actualPerResult / goalCents) : null,
    if_cpm_at_plan_cents: ifCpm,
    if_click_rate_at_plan_cents: ifCtr,
    if_both_at_plan_cents: ifBoth,
    /**
     * ⚠️ THE ONE INFERENCE THAT NEEDS NO BAND. With CPM and click rate both moved to plan, anything
     * still above the goal has to come from below the click — the page, the offer, the audience's
     * intent. True or false, it is exact, and it is the answer that would have stopped read 7
     * blaming a landing page on a campaign whose whole problem was a $157 CPM.
     */
    after_click_is_the_gap: ifBoth != null && goalCents ? ifBoth > goalCents : null,
  };

  return {
    // Where the compared-against numbers came from, so the read can weigh them like any other
    // estimate: this plan's own committed bands, or a category estimate standing in for them.
    basis: basis || "goal_only",
    cost_per_click: perClick,
    cost_per_result: perResult,
  };
}
