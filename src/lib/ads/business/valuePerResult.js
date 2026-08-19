/**
 * What is ONE conversion of this campaign actually worth?
 *
 * ⚠️ THE WHOLE PROFIT MODEL RESTED ON AN ASSUMPTION NOBODY STATED: that a
 * conversion is a sale. computeProfitabilityCheck has always computed
 * `revenue = conversions × aov`, with no branch on what the campaign optimises
 * for. That is exactly right for SALES, where a conversion IS a sale at AOV,
 * and wrong for everything else.
 *
 * Live 2026-08-19, a LEADS campaign for a $59/month product: 8 projected
 * signups were booked as $473 of revenue. The plan's own band catalog carried
 * `signup_to_paid: 25%` from two cited sources — about 2 of those 8 would pay —
 * so the projection was roughly four times too kind, and the verdict flipped
 * from unviable to "tight" on the strength of it.
 *
 * ## Why the existing lead math never ran
 *
 * The correct formula already lived in campaignMode.js: `lead value = deal value
 * × close rate`. It was gated on `campaign_mode === "lead_gen"`, and that mode
 * is inferred from *does this business have products in its catalog*. So the
 * routing key was the shape of the BUSINESS when the question is the shape of
 * the CAMPAIGN. Any product business running a signup or free-trial campaign
 * fell straight through the crack — which is most SaaS, most of the time.
 *
 * A conversion's value comes from what the conversion IS.
 *
 * ## Unknown is an answer
 *
 * ⚠️ AND IT IS THE ONE THIS FILE EXISTS TO MAKE POSSIBLE. Before, a lead with no
 * close rate silently became a full-price sale, because there was no way to say
 * "we don't know" — every path had to return a number. Returning `known: false`
 * lets the projection stop instead of guessing, and lets Blot ask the one
 * question that would make the forecast real, BEFORE the money is spent rather
 * than after. A confident wrong number is worse than an honest gap.
 *
 * Pure — no IO, no model calls.
 */

import { isUpperFunnelObjective } from "./objectiveMapping";

/** What one result of this campaign IS, which decides how it is valued. */
export const RESULT_BASIS = {
  SALE: "sale",     // SALES — the conversion is the purchase
  LEAD: "lead",     // LEADS — a lead is worth a sale times the rate it closes
  INSTALL: "install", // APP_INSTALLS — an install is not a customer either
  NONE: "none",     // TRAFFIC / AWARENESS / ENGAGEMENT — no sale, no revenue model
};

const norm = (o) => String(o || "").toUpperCase().replace(/^OUTCOME_/, "");

/** Which basis this objective's results are valued on. */
export function resultBasisFor(objective) {
  const o = norm(objective);
  if (o === "SALES") return RESULT_BASIS.SALE;
  if (o === "LEADS") return RESULT_BASIS.LEAD;
  if (o === "APP_INSTALLS" || o === "APP_PROMOTION") return RESULT_BASIS.INSTALL;
  if (isUpperFunnelObjective(o)) return RESULT_BASIS.NONE;
  // An objective nothing recognises is not quietly treated as a sale. The
  // default that produced the bug was "assume revenue"; the default now is
  // "say so".
  return RESULT_BASIS.NONE;
}

const positive = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
/** A rate given as a percent (0-100), which is how every caller stores one. */
const ratePct = (n) => {
  const v = positive(n);
  return v != null && v <= 100 ? v : null;
};

/**
 * The revenue one conversion of this campaign brings in.
 *
 * @param {Object} args
 * @param {string} args.objective            SALES | LEADS | APP_INSTALLS | TRAFFIC | ...
 * @param {number} [args.aovCents]           Revenue per SALE (unit price, not basket AOV)
 * @param {number} [args.leadValueCents]     What the owner says one lead is worth, directly
 * @param {number} [args.closeRatePct]       What the owner says converts to paying, 0-100
 * @param {number} [args.benchmarkCloseRatePct] A cited industry rate, used only as a labelled fallback
 * @returns {{ cents: number|null, basis: string, source: string|null, known: boolean }}
 */
export function valuePerResult({
  objective,
  aovCents = null,
  leadValueCents = null,
  closeRatePct = null,
  benchmarkCloseRatePct = null,
} = {}) {
  const basis = resultBasisFor(objective);
  const unknown = (source = null) => ({ cents: null, basis, source, known: false });

  // ⚠️ NO SALE, NO REVENUE MODEL. A traffic campaign buys attention, and pricing
  // a click at the product's AOV would grade reach against a sale bar — the one
  // thing planSummary already refuses to do for these objectives.
  if (basis === RESULT_BASIS.NONE) return unknown();

  if (basis === RESULT_BASIS.SALE) {
    const cents = positive(aovCents);
    return cents ? { cents, basis, source: "unit_price", known: true } : unknown();
  }

  // A lead and an install are the same problem: the result is a step toward a
  // customer, not a customer. Owner-stated beats derived, derived beats cited.
  const stated = positive(leadValueCents);
  if (stated) return { cents: stated, basis, source: "owner_lead_value", known: true };

  const sale = positive(aovCents);
  const owned = ratePct(closeRatePct);
  if (sale && owned) {
    return { cents: Math.round(sale * (owned / 100)), basis, source: "owner_close_rate", known: true };
  }

  // ⚠️ A CITED BENCHMARK IS USABLE AND MUST BE LABELLED AS ONE. It is far better
  // than the old behaviour (assume every lead pays in full) and far worse than
  // asking. The source rides along so the brief can say whose number it is and
  // Blot can ask for theirs.
  const cited = ratePct(benchmarkCloseRatePct);
  if (sale && cited) {
    return { cents: Math.round(sale * (cited / 100)), basis, source: "benchmark_close_rate", known: true };
  }

  return unknown();
}

/**
 * Plain-English reason a projection cannot be made, for the surface that has to
 * explain itself. Null when the value IS known.
 *
 * Written as the question to ask rather than the field that is missing: "what is
 * a signup worth to you" is answerable by an owner, "leadValueCents is null" is
 * not.
 */
export function whyValueUnknown(resolved) {
  if (!resolved || resolved.known) return null;
  if (resolved.basis === RESULT_BASIS.NONE) {
    return "This objective buys attention, not sales, so there is no revenue to project. "
      + "Judge it on cost per result against a baseline instead.";
  }
  const thing = resolved.basis === RESULT_BASIS.INSTALL ? "install" : "lead";
  return `We don't know what one ${thing} is worth yet. Ask what share of ${thing}s become `
    + `paying customers, or what a ${thing} is worth directly, and the projection becomes real. `
    + `Without it, cost per ${thing} is the only honest bar.`;
}
