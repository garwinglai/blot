/**
 * Shared conversion-event posture — the judgment Blot applies when deciding which
 * Meta optimization event to run. Used VERBATIM in BOTH surfaces so they reason
 * the event the same way and can't contradict each other:
 *   - the conversational planner prompt (buildSimplePrompt) — the chat the user
 *     talks to, and
 *   - the adaptive strategist's choice prompt (buildChoicePrompt) — the LLM that
 *     makes the binding call when the plan is built.
 *
 * Posture, NOT a threshold table — the LLM decides; this is how to think about it.
 * Sourced from Meta Advantage+/Andromeda guidance: the modern algorithm optimizes
 * the true conversion (Purchase) even on thin or cold signal by leaning on the
 * pixel's history and Meta's broad cross-advertiser data, so the old "warm up the
 * pixel with a cheaper event first" playbook is largely obsolete.
 */
export const OPTIMIZATION_EVENT_POSTURE = `Conversion event (which event to optimize for, once the objective is set):
- Default to the event that IS the goal — for a sales business, Purchase. Modern Meta optimizes Purchase well even on a cold pixel or a modest budget by leaning on its broad signal, so don't reflexively drop to a shallower event to "gather data faster." A shallower proxy (Add to Cart, View Content) chases cart-adders and browsers, not buyers, and usually raises the real cost per sale.
- Step to a shallower event ONLY when the budget is genuinely too thin to give Meta meaningful purchase signal AND the pixel has little purchase history to lean on. When you do, prefer Initiate Checkout — closest to a real purchase — over Add to Cart, and treat it as a temporary bootstrap to graduate back to Purchase as signal builds.
- This is a tradeoff to surface with judgment, never a silent downgrade.`;
