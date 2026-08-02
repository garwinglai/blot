/**
 * Optimization event cascade — pick the Meta conversion event Blot should
 * optimize for given budget + target CPA.
 *
 * FACT: Meta needs ~50 weekly events per ad set to exit the learning phase.
 * If the expected number of PURCHASE events is below that, Meta's algorithm
 * never stabilizes and CPAs run high. The honest fix is to optimize for a
 * higher-funnel event (ADD_TO_CART, VIEW_CONTENT) that fires more often, so
 * the algorithm has enough signal to learn.
 *
 * Cascade (most-valuable → least-valuable):
 *   PURCHASE → ADD_TO_CART → VIEW_CONTENT → LINK_CLICK
 *
 * Ratios:
 *   OPINION. Industry DTC averages:
 *     4:1  ADD_TO_CART : PURCHASE
 *     16:1 VIEW_CONTENT : PURCHASE
 *   These are rough proxies. When Blot accumulates per-industry performance
 *   data, replace with measured values. Documented here, not buried.
 *
 * Fallback: LINK_CLICK is always available but is the weakest optimization
 * target — use it only when budget can't sustain 50 weekly events on any
 * higher-funnel event either.
 *
 * Pure function. No I/O. No external calls.
 */

const WEEKLY_EVENT_TARGET = 50; // Meta's learning-phase threshold (FACT)

/**
 * Industry-averaged upstream:downstream conversion ratios.
 * @see OPINION note above — refine with Blot data when available.
 */
const ATC_TO_PURCHASE = 4;    // 4 add-to-carts per purchase
const VC_TO_PURCHASE = 16;    // 16 view-contents per purchase

export const OptimizationEvent = Object.freeze({
  PURCHASE: "PURCHASE",
  ADD_TO_CART: "ADD_TO_CART",
  VIEW_CONTENT: "VIEW_CONTENT",
  LINK_CLICK: "LINK_CLICK",
});

/** Meta's learning-phase threshold in weekly events per ad set (FACT). */
export const LEARNING_PHASE_WEEKLY_EVENTS = WEEKLY_EVENT_TARGET;

/**
 * Pick the optimization event from an already-projected weekly PURCHASE count.
 * The single source of truth for "which event clears Meta's ~50/week learning
 * threshold" — shared by computeOptimizationEvent (budget + CPA) and the plan-
 * edit cascade (funnel-projected events) so both tell the same story.
 * @param {number} projectedWeeklyPurchases
 * @returns {"PURCHASE" | "ADD_TO_CART" | "VIEW_CONTENT" | "LINK_CLICK"}
 */
export function eventForWeeklyPurchases(projectedWeeklyPurchases) {
  const p = Number(projectedWeeklyPurchases);
  if (!Number.isFinite(p) || p <= 0) return OptimizationEvent.LINK_CLICK;
  if (p >= WEEKLY_EVENT_TARGET) return OptimizationEvent.PURCHASE;
  if (p * ATC_TO_PURCHASE >= WEEKLY_EVENT_TARGET) return OptimizationEvent.ADD_TO_CART;
  if (p * VC_TO_PURCHASE >= WEEKLY_EVENT_TARGET) return OptimizationEvent.VIEW_CONTENT;
  return OptimizationEvent.LINK_CLICK;
}

/**
 * @param {number} dailyBudgetCents
 * @param {number} targetCpaCents
 * @returns {"PURCHASE" | "ADD_TO_CART" | "VIEW_CONTENT" | "LINK_CLICK"}
 */
export function computeOptimizationEvent(dailyBudgetCents, targetCpaCents) {
  const daily = Number(dailyBudgetCents);
  const cpa = Number(targetCpaCents);

  // Missing / invalid budget → LINK_CLICK fallback (can always click).
  if (!Number.isFinite(daily) || daily <= 0) return OptimizationEvent.LINK_CLICK;
  // Missing / invalid target CPA → can't do the math; fall back safely.
  if (!Number.isFinite(cpa) || cpa <= 0) return OptimizationEvent.LINK_CLICK;

  return eventForWeeklyPurchases((daily * 7) / cpa);
}
