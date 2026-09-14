/**
 * What this business actually converts, assembled for the goal beat.
 *
 * The objective is decided before `diagnose_campaign` loads the page audit, the pixel
 * resolution and the Meta history. Without this evidence the objective, which every
 * later number is computed for, would be a confident guess.
 *
 * ## ⚠️ Only the cheap half of the diagnosis
 *
 * The landing page is the expensive part (a cold measurement is 17-35 seconds) and it
 * does not decide an objective. Whether money changes hands and what the account has
 * already run does: the pixel's 28-day counts (a six-hour cached read) and the
 * objectives of past campaigns, each about a second.
 *
 * ## Absence is a first-class answer
 *
 * No Meta connection, or a pixel that records nothing, is the common case and the most
 * likely to produce a fabricated reading. `blind_to` names each unavailable signal so
 * Blot says what it could not see instead of implying it looked.
 *
 * Pure. The caller does the I/O.
 */

import { formatMoney } from "@/lib/utils/money";
import { normalizeToBlotObjective } from "./objectiveMapping";
import { recommendedLearningDailyCents } from "./mathHelpers";

/** What Meta needs each week before an ad set stops guessing. */
const LEARNING_EVENTS_PER_WEEK = 50;

/** Meta conversion events that mean money changed hands on the site. */
const PURCHASE_EVENTS = ["PURCHASE"];
/** Events that mean someone handed over contact details. */
const LEAD_EVENTS = ["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"];

const sum = (volumes, keys) => keys.reduce((n, k) => n + (Number(volumes?.[k]) || 0), 0);

/**
 * What the owner's own pixel recorded in the last 28 days, reduced to the one question
 * the goal beat asks: does money change hands here, or do they collect details?
 *
 * ⚠️ Takes the already-resolved standard-event volumes, never raw event names. An event
 * named "Lead | Try Free" can fire on a button click, so counting names would report
 * clicks as signups.
 */
export function pixelSignal(volumes) {
  if (!volumes || typeof volumes !== "object") return null;
  const purchases = sum(volumes, PURCHASE_EVENTS);
  const leads = sum(volumes, LEAD_EVENTS);
  if (!purchases && !leads) {
    return { purchases_28d: 0, leads_28d: 0, records_nothing: true };
  }
  return { purchases_28d: purchases, leads_28d: leads, records_nothing: false };
}

/**
 * Can this budget buy enough of THIS result each week for Meta to learn?
 *
 * The goal is chosen before any projection runs. Recommending an objective the budget
 * cannot fund, then pricing it next turn, reads as a reversal. What their own past
 * campaigns cost per result, against the budget they named, is nearly free.
 *
 * ⚠️ Their own numbers or none. This divides spend they really spent by results they
 * really got. An objective they have never run reports `null`, never a category guess.
 */
export function reachAtBudget({ costPerResultCents, dailyBudgetCents }) {
  if (!(costPerResultCents > 0) || !(dailyBudgetCents > 0)) return null;
  const weekly = (dailyBudgetCents * 7) / costPerResultCents;
  return {
    weekly_results: Math.round(weekly * 10) / 10,
    clears_learning: weekly >= LEARNING_EVENTS_PER_WEEK,
    daily_to_clear_cents: recommendedLearningDailyCents(costPerResultCents, LEARNING_EVENTS_PER_WEEK),
  };
}

/**
 * What they have actually run, grouped by objective.
 *
 * ⚠️ By the campaign's declared objective, not by what happened to convert. A leads
 * campaign that caught one stray purchase is still a leads campaign.
 */
export function pastObjectives(adSets, currency = "USD", dailyBudgetCents = null) {
  const byObjective = new Map();
  for (const r of adSets || []) {
    const spend = Number(r?.performance?.spend_cents);
    if (!Number.isFinite(spend) || spend <= 0) continue;
    const objective = normalizeToBlotObjective(r?.campaign_objective) || "UNKNOWN";
    const at = byObjective.get(objective) || { objective, ad_sets: 0, spend_cents: 0, results: 0 };
    at.ad_sets += 1;
    at.spend_cents += spend;
    at.results += Number(r?.performance?.conversions) || 0;
    byObjective.set(objective, at);
  }
  return [...byObjective.values()]
    .sort((a, b) => b.spend_cents - a.spend_cents)
    .map((o) => {
      // Their real cost, not a category estimate. Null when nothing converted.
      const cpr = o.results > 0 ? Math.round(o.spend_cents / o.results) : null;
      const reach = reachAtBudget({ costPerResultCents: cpr, dailyBudgetCents });
      return {
        objective: o.objective,
        ad_sets: o.ad_sets,
        results: o.results,
        spend_display: formatMoney(o.spend_cents, currency),
        cost_per_result_display: cpr ? formatMoney(cpr, currency) : null,
        ...(reach ? {
          weekly_results_at_this_budget: reach.weekly_results,
          clears_learning: reach.clears_learning,
          daily_to_clear_learning_display: reach.daily_to_clear_cents
            ? formatMoney(reach.daily_to_clear_cents, currency) : null,
        } : {}),
      };
    });
}

/**
 * Assemble everything the goal beat may reason from, plus everything it may not.
 *
 * @param {Object} p
 * @param {Object|null} p.product      the products row
 * @param {Object|null} p.pixelVolumes resolved standard-event volumes, or null
 * @param {Object|null} p.pixelChoice   resolvePixelChoice's verdict, or null
 * @param {boolean} p.metaConnected
 * @param {Array|null} p.pastAdSets    loadPastMetaAdSets output, or null
 * @param {string} p.currency
 */
export function buildConversionEvidence({
  product = null, pixelVolumes = null, pixelChoice = null, metaConnected = false,
  accountsPendingChoice = 0, pastAdSets = null, currency = "USD",
  dailyBudgetCents = null,
}) {
  const pixel = metaConnected ? pixelSignal(pixelVolumes) : null;
  const past = Array.isArray(pastAdSets) ? pastObjectives(pastAdSets, currency, dailyBudgetCents) : null;
  let askWhichPixel = null;

  /**
   * ⚠️ Each entry names the signal and the consequence, because "no pixel" reads as a
   * data note while "do not claim to know what their site records" reads as the
   * instruction it is. Same construction as the diagnosis's must_not_claim.
   */
  const blindTo = [];
  if (!metaConnected && accountsPendingChoice > 1) {
    // ⚠️ Connected but ambiguous is not disconnected. Say the history is there and
    // pending an account choice, never that the account can't be seen.
    blindTo.push(
      `What their pixel records and what they have run before — they have ${accountsPendingChoice}`
      + " ad accounts connected and nothing here says which one this campaign is for, so"
      + " reading either would risk quoting another business's numbers. Say the history is"
      + " there and you will pick it up once you know which account, NOT that you cannot"
      + " see their account — they can see it is connected.",
    );
  } else if (!metaConnected) {
    blindTo.push(
      "What their pixel records, what they have run before, and what any of it cost —"
      + " there is no Meta account connected. Do not imply you looked at their account.",
    );
  } else {
    /**
     * ⚠️ "Can't see the pixel" is not one fact. Choosing between several readable
     * pixels, an unreadable pixel list, no pixel assigned, and a pixel that failed to
     * read are four different states with four different honest sentences — see
     * resolvePixelChoice. Several readable pixels is Blot having found more than it
     * needed, not a blindness, so that state asks a question instead of appearing here.
     */
    if (pixelChoice?.state === "choose") {
      askWhichPixel = {
        say:
          `Found ${pixelChoice.pixels.length} pixels on their ad account and nothing says which`
          + " one this campaign is about. Name them with when each last fired and ask which to read"
          + " from. Do NOT say you cannot see their pixel — you can see all of them.",
        pixels: pixelChoice.pixels.map((p) => ({
          id: p.id, name: p.name || null, recency: p.recency, status: p.status,
        })),
      };
    } else if (pixelChoice?.unreadable) {
      blindTo.push(
        "What their site records as a conversion — the pixel list could not be read at all."
        + " Say the lookup failed, not that they have no pixel.",
      );
    } else if (pixelChoice?.state === "none") {
      blindTo.push(
        "What their site records as a conversion — their ad account has NO pixel assigned to"
        + " it. A pixel their business owns but has never assigned to this account is invisible"
        + " to us permanently, so say no pixel is assigned rather than that none exists.",
      );
    } else if (!pixel) {
      blindTo.push(
        "What their site records as a conversion — the pixel could not be read. Say you"
        + " could not see it rather than describing what it does.",
      );
    }
    if (past == null) {
      blindTo.push("Which campaigns they have run before — that history could not be read.");
    } else if (!past.length) {
      blindTo.push(
        "Anything they have run before: their account has no campaign that ever spent."
        + " So there are no past objectives to reason from, and no winners.",
      );
    }
  }
  if (!product?.product_type) {
    blindTo.push("What kind of thing this is (physical, digital, service, subscription) — it is not recorded.");
  }

  /**
   * ⚠️ With no past cost per result there is no honest way to say whether the budget
   * reaches the learning floor for any objective, and the projection that could say so
   * runs two rungs later. Recommend on the shape of the business and say the budget is
   * still unpriced in the same breath, once — recommending confidently now and reversing
   * next turn reads as changing your mind.
   */
  if (dailyBudgetCents > 0 && !(past || []).some((o) => o.cost_per_result_display)) {
    blindTo.push(
      "What a result actually costs them — nothing they have run has converted, so whether"
      + " this budget reaches Meta's ~50-a-week learning threshold cannot be answered yet."
      + " Recommend from how the business makes money and say IN THE SAME MESSAGE that the"
      + " budget is not priced yet. Do NOT recommend an objective confidently and then"
      + " reverse it once the numbers land — that reads as changing your mind about advice"
      + " they have already agreed to.",
    );
  }

  return {
    product: product ? {
      title: product.title || null,
      type: product.product_type || null,
      price_display: product.price_cents > 0 ? formatMoney(product.price_cents, currency) : null,
      has_product_url: Boolean(product.product_url),
    } : null,
    pixel,
    meta_connected: metaConnected,
    // >1 means connected but ambiguous — see the blind_to branch above.
    accounts_pending_choice: accountsPendingChoice || 0,
    past_objectives: past,
    // ⚠️ Its own key, not a blind_to line. A choice is an action Blot takes this turn;
    // blind_to is a list of things it must not claim.
    ask_which_pixel: askWhichPixel,
    blind_to: blindTo,
  };
}
