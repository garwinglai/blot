/**
 * What this business actually converts, assembled for the goal beat.
 *
 * ## ⚠️ THE GOAL BEAT WAS TOLD TO GROUND IN FOUR THINGS IT COULD NOT SEE
 *
 * The guidance for that rung says: "Read how this business actually makes money — what
 * the page asks a visitor to do, whether money changes hands on the site, what their
 * pixel already records, what they have run before". Every one of those arrives at the
 * DIAGNOSIS beat, two rungs later. The page audit, the pixel resolution and the Meta
 * history are all loaded by `diagnose_campaign`, which cannot run until a budget is
 * priced, which cannot happen until the objective is decided.
 *
 * So the objective — the decision every later number is computed FOR — was the one
 * decision made with no evidence at all. A prompt that tells a model to read something
 * it has not been given does not produce caution; it produces a confident guess in the
 * shape of a reading. The owner's note was "Assumed sales campaign before ever talking
 * about it... when blot sees the product and business, it should recommend a campaign
 * for the user to confirm instead of jumping straight to a campaign objective".
 *
 * ## ⚠️ THE CHEAP HALF OF THE DIAGNOSIS, AND ONLY THE CHEAP HALF
 *
 * The expensive part of that read is the landing page: a cold measurement is 17-35
 * seconds and it is the long pole of the whole turn. It is also not what decides an
 * objective. What decides an objective is whether money changes hands and what the
 * account has already done — the pixel's own 28-day counts (a six-hour cached read) and
 * the objectives of their past campaigns. Both are about a second, and the page can
 * still have its say two rungs later where it belongs.
 *
 * ## ⚠️ IT REPORTS WHAT IT COULD NOT SEE, WHICH IS THE POINT
 *
 * An owner with no Meta connection, or a pixel that records nothing, is the common case
 * and the one most likely to produce a fabricated reading. So absence is a first-class
 * answer here: `blind_to` names each signal that was unavailable, so Blot says "I cannot
 * see your pixel, so I am going on what you sell" instead of implying it looked.
 *
 * Pure. The caller does the I/O.
 */

import { formatMoney } from "@/lib/utils/money";
import { normalizeToBlotObjective } from "./objectiveMapping";

/** Meta conversion events that mean money changed hands on the site. */
const PURCHASE_EVENTS = ["PURCHASE"];
/** Events that mean someone handed over contact details. */
const LEAD_EVENTS = ["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"];

const sum = (volumes, keys) => keys.reduce((n, k) => n + (Number(volumes?.[k]) || 0), 0);

/**
 * What the owner's own pixel recorded in the last 28 days, reduced to the one question
 * the goal beat asks: does money change hands here, or do they collect details?
 *
 * ⚠️ RESOLVED THROUGH THE OWNER'S MAPPING, NEVER RAW EVENT NAMES. A live pixel fires
 * "Lead | Try Free" thirty times and not one is a lead — it fires on the CLICK. Counting
 * a name into a conversion bucket is how button clicks got reported as signups, so this
 * takes the already-resolved standard-event volumes and nothing else.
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
 * What they have actually run, grouped by objective.
 *
 * ⚠️ BY THE CAMPAIGN'S DECLARED OBJECTIVE, not by what happened to convert. A leads
 * campaign that caught one stray purchase is still a leads campaign — that is what the
 * owner asked Meta to go and find, and it is the honest answer to "what have you run
 * before". `campaign_objective` rides on every past ad set for exactly this.
 */
export function pastObjectives(adSets, currency = "USD") {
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
    .map((o) => ({
      objective: o.objective,
      ad_sets: o.ad_sets,
      results: o.results,
      spend_display: formatMoney(o.spend_cents, currency),
    }));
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
}) {
  const pixel = metaConnected ? pixelSignal(pixelVolumes) : null;
  const past = Array.isArray(pastAdSets) ? pastObjectives(pastAdSets, currency) : null;
  let askWhichPixel = null;

  /**
   * ⚠️ EACH ENTRY NAMES THE SIGNAL AND THE CONSEQUENCE, because "no pixel" reads as a
   * data note while "do not claim to know what their site records" reads as the
   * instruction it is. Same construction as the diagnosis's must_not_claim.
   */
  const blindTo = [];
  if (!metaConnected && accountsPendingChoice > 1) {
    /**
     * ⚠️ CONNECTED TWICE IS NOT DISCONNECTED, AND SAYING SO WAS A LIE ABOUT THEIR OWN
     * ACCOUNT. Live 2026-09-12 an owner with two accounts and 45 imported campaigns was
     * told "I can't see your Meta account or pixel" twice in the first two messages, and
     * eight minutes later the same conversation asked which of their two accounts to
     * use. The resolver was right to refuse to guess; the sentence built on that refusal
     * was wrong.
     */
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
     * ## ⚠️ "I CAN'T SEE YOUR PIXEL" IS FOUR DIFFERENT FACTS AND THREE OF THEM ARE FALSE
     *
     * This branch used to fire on a null pixel and say one thing: the pixel could not be
     * read. For an owner who has simply never finished a build — so nothing pinned a
     * pixel — that is a false statement about their own account, made on the turn that
     * decides whether they believe this thing can look anything up. The owner reported it
     * twice. See resolvePixelChoice for the four states and why they need four sentences.
     *
     * ⚠️ THE ASK IS NOT A BLINDNESS. Several readable pixels is Blot having found MORE
     * than it needed, not less, and filing it under "what I could not see" is what turned
     * a one-line question into an apology.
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
    /**
     * ⚠️ ITS OWN KEY, NOT A blind_to LINE. A choice is an action Blot takes this turn;
     * blind_to is a list of things it must NOT claim. Folding one into the other is how
     * "which of these three pixels" came out as "I can't see your pixel".
     */
    ask_which_pixel: askWhichPixel,
    blind_to: blindTo,
  };
}
