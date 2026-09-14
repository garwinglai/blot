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

  // A cited benchmark is usable but must be labelled as one. The source rides
  // along so the brief can say whose number it is and Blot can ask for theirs.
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
