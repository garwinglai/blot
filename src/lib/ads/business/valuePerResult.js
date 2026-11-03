/**
 * What is ONE conversion of this campaign actually worth?
 *
 * computeProfitabilityCheck computes `revenue = conversions × value`, with no
 * branch on what the campaign optimizes for. On SALES a conversion is a sale at
 * AOV. On LEADS it is a lead, worth the sale times the close rate. The value is
 * routed on the CAMPAIGN's objective, not on whether the business has products,
 * so a product business running a signup campaign is still valued as leads.
 *
 * ⚠️ Unknown is an answer. A lead with no close rate returns `known: false`
 * instead of silently becoming a full-price sale, so the projection stops and
 * Blot can ask the question that makes the forecast real before money is spent.
 *
 * ⚠️ AND THERE IS NO BENCHMARK FALLBACK. There was one — `benchmarkCloseRatePct`, a cited
 * signup-to-paid rate — and it made `known: true` on campaigns where nobody had said
 * anything. Owner's rule (2026-09-21): Blot does not guess a close rate or a lifetime value,
 * because a borrowed rate times ONE billing period of a subscription is two guesses deep and
 * it reads as a fact. Live plan 2e25b242 priced a lead at $11.06 that way and stamped the
 * campaign `weak`, against its own $61.70 goal — every honest result would have looked like
 * a loss. The parameter is gone rather than merely unused, so it cannot be wired back by a
 * caller that wants a number. What to say instead lives in `resultValueLevers.js`: it solves
 * the same equation for whichever input is missing and gives the owner a question with a
 * number in it.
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
  // An objective nothing recognises is not quietly treated as a sale.
  return RESULT_BASIS.NONE;
}

/**
 * The close rate a campaign is priced on: what the owner said in this chat first (newest), then the
 * rate saved on the product (products.close_rate_pct, 2026-11-03). Null when neither. Percent, 0-100.
 * Pure. One rule for setup, the plan build and the analysis, so they never disagree.
 */
export function closeRateFor({ intake = null, product = null } = {}) {
  const said = Number(intake?.close_rate_pct);
  if (said > 0 && said <= 100) return said;
  const saved = Number(product?.close_rate_pct);
  return saved > 0 && saved <= 100 ? saved : null;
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
 * @returns {{ cents: number|null, basis: string, source: string|null, known: boolean }}
 */
export function valuePerResult({
  objective,
  aovCents = null,
  leadValueCents = null,
  closeRatePct = null,
} = {}) {
  const basis = resultBasisFor(objective);
  const unknown = (source = null) => ({ cents: null, basis, source, known: false });

  // No sale, no revenue model. A traffic campaign buys attention, and pricing a
  // click at the product's AOV would grade reach against a sale bar.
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

  // ⚠️ AND THAT IS THE LAST BRANCH. The next one used to be a cited industry close rate.
  // Owner-stated or unknown — there is no third answer.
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
