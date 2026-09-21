/**
 * Pre-launch gate: the owner has confirmed WHICH pixel event counts as a result.
 *
 * ⚠️ THIS IS A BLOCKER BECAUSE THE WARNING WAS NOT ENOUGH. Meta matches the
 * event name EXACTLY. A pixel whose buttons fire "Lead | Try Free" never
 * satisfies a standard LEAD target, so the campaign optimises against something
 * that has never fired and Meta bids blind — a live campaign ran at a $119 CPM
 * that way, roughly four times normal, while every gate read green. It shipped
 * as a soft advisory whose closing line was "if you know it's connected, you're
 * safe to launch". The owner did know it was connected. That sentence was true
 * and the conclusion was wrong, and a warning you can read past is not a catch.
 *
 * Only gates when there is a real choice to make: the standard event has never
 * fired AND the pixel is firing something else that could be it. A pixel with
 * nothing to offer gets the soft advisory instead — blocking a launch on a
 * dropdown with no options is a dead end, not a safeguard.
 *
 * Confirming is a click either way. Picking "the standard event" is a valid
 * answer and passes the gate: the point is that the owner LOOKED, not that they
 * changed something.
 *
 * Gate schema (shared): { id, ok, severity, title, detail, cta, meta? }
 */

import { getPixelEventBreakdown, getPixelEventNames, conversionCandidates, likelyMatches, canonicalEvent } from "@/services/meta/pixelStats";
import { legalOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";

const EVENT_LABELS = {
  PURCHASE: "purchase",
  LEAD: "lead",
  ADDTOCART: "add to cart",
  INITIATECHECKOUT: "checkout",
  COMPLETEREGISTRATION: "registration",
  VIEWCONTENT: "content view",
  SUBSCRIBE: "subscription",
  LANDINGPAGEVIEWS: "landing page view",
  LINKCLICK: "link click",
};

/** Only Sales and Leads are graded on a pixel conversion; the rest use a goal. */
function isConversionObjective(objective) {
  const f = normalizeToBlotObjective(objective);
  return f === "SALES" || f === "LEADS";
}

/** Soft = filtered out of the UI entirely; hard = shown, and blocks when !ok. */
const SOFT = { id: "conversion_event", ok: true, severity: "soft", title: "", detail: "" };

export async function checkConversionEvent({ planData, objective, pixelId, accessToken }) {
  /**
   * ⚠️ UPPER-FUNNEL CAMPAIGNS HAVE NO PIXEL CONVERSION TO GRADE. Traffic,
   * Awareness and Engagement ship promoted_object: null and optimise on a
   * delivery goal, so none of this applies. Without this guard the check fell
   * through to the old "PURCHASE" default and told a Traffic campaign its pixel
   * was not recording purchases, which it was never going to and never needed to.
   */
  if (!isConversionObjective(objective)) return SOFT;
  if (!pixelId || !accessToken) return SOFT;

  /**
   * ⚠️ THE EVENT LIVES ON THE AD SET, NOT ONLY ON THE PLAN. Meta keeps the
   * conversion event per ad set, so the Ad Sets tab writes it there — and this
   * check read `planData.optimization_event` alone, which stayed null. The
   * result was a gate that said "Pick a conversion event" no matter how many
   * times the owner picked one, and a picker whose labels never caught up.
   * Read what push will read: the ad set's choice, then the plan's.
   */
  const chosen =
    getAdSets(planData).map((a) => a?.optimization_event).find(Boolean)
    || planData?.optimization_event
    || null;

  /**
   * ⚠️ THIS USED TO HARDCODE "LEAD" FOR EVERY LEADS CAMPAIGN, discarding the
   * plan's own choice. A signup-led business that correctly optimised on
   * CompleteRegistration was still checked against a form-fill LEAD, so doing
   * the right thing looked like a failure and the gate never closed. Read the
   * plan's choice, but only when it is legal for this objective — a stale
   * PURCHASE left over from a Sales plan must still fall back to LEAD.
   */
  /**
   * ⚠️ WITH NOTHING CHOSEN THERE IS NO EXPECTED EVENT, AND WE MUST NOT INVENT ONE.
   * legalOptimizationEvent falls back to the objective's default, so an unset
   * Sales plan resolved to PURCHASE and every line below described a purchase —
   * a gate titled "Pick what counts as a purchase" shown to an owner who had
   * never said they wanted purchases. That is the same silent default the ad-set
   * menu was fixed for, surfacing as copy instead. Null stays null.
   */
  const expected = chosen ? canonicalEvent(legalOptimizationEvent(objective, chosen)) : null;
  const label = (expected && EVENT_LABELS[expected]) || "conversion";

  /**
   * ⚠️ NOTHING CHOSEN MEANS THERE IS NOTHING TO ASK YET, SO DO NOT ASK.
   *
   * The pixel question is "which of your events counts as a purchase" — it only
   * has meaning once something has said the campaign wants purchases. Offering
   * the list first inverts the order: the owner picks a pixel event, believes
   * the decision is made, and the actual target is still unset behind them on
   * the Ad sets tab. Say what is missing and where to fix it instead. Returns
   * before the pixel read because there is nothing to render from it.
   */
  if (!chosen) {
    return {
      id: "conversion_event",
      ok: false,
      severity: "hard",
      title: "Set your conversion event first",
      detail:
        "Pick the conversion event on the Ad sets tab. Once it is set, you can " +
        "choose which of your pixel's events counts as one.",
      cta: null,
      meta: { candidates: [], picked: null, label, confirmed: false, unset: true },
    };
  }

  const breakdown = await getPixelEventBreakdown(accessToken, pixelId);
  if (!breakdown) return SOFT;                                   // unknown — never block on a failed call
  const totalFired = Object.values(breakdown).reduce((s, n) => s + n, 0);
  if (totalFired === 0) return SOFT;                             // cold pixel — checkPixel owns that

  /**
   * ⚠️ THE CANDIDATE LIST IS THE PIXEL'S, NOT THE SELECTION'S, AND IT IS READ
   * BEFORE THE "ALREADY FINE" EXIT.
   *
   * Which events a pixel fires has nothing to do with which one you are
   * optimising toward, but returning SOFT the moment the chosen event was
   * already firing dropped the row and every option with it — so the menu
   * appeared to shrink to nothing once your setup was correct, and you could not
   * see the alternatives or switch without first re-breaking it.
   */
  const candidates = conversionCandidates(await getPixelEventNames(accessToken, pixelId) || []);
  if (!candidates.length) return SOFT;                           // nothing to pick — advisory covers it

  const picked = planData?.optimization_custom_event || null;
  const confirmed = !!planData?.conversion_event_confirmed_at;
  const close = likelyMatches(candidates, label);
  // The standard event is arriving, so there is nothing here to get wrong and
  // nothing to make the owner confirm. Still shown, still changeable.
  const alreadyFiring = (breakdown[canonicalEvent(expected)] || 0) > 0;
  const settled = alreadyFiring || confirmed;
  const article = /^[aeiou]/i.test(label) ? "an" : "a";

  let detail;
  if (picked && confirmed) detail = `Meta will count "${picked}" as ${article} ${label}.`;
  else if (alreadyFiring) detail = `Your pixel is sending the standard ${label} event, so Meta will count that.`;
  else if (confirmed) detail = `Meta will wait for the standard ${label} event.`;
  else {
    const n = close.length || candidates.length;
    detail =
      `Your pixel has never sent the standard ${label} event, but it is firing ` +
      `${n} other event${n === 1 ? "" : "s"}` +
      `${close.length ? ` that look like ${article} ${label}` : ""}. ` +
      `Meta matches the name exactly, so pick the one that counts before you launch.`;
  }

  return {
    id: "conversion_event",
    ok: settled,
    severity: "hard",
    title: settled ? "Conversion event" : `Pick what counts as ${article} ${label}`,
    detail,
    // Settled: the event name Meta will count, nothing else. Unsettled rows fall
    // back to `detail`, which is the sentence that explains the choice.
    value: settled ? (picked && confirmed ? picked : expected) : null,
    cta: null,
    meta: { candidates, picked, label, confirmed, alreadyFiring },
  };
}
