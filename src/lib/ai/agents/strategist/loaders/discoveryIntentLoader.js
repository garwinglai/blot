/**
 * Discovery intent loader — reads conversation.metadata.discovery_intent
 * (set by route.js when discoveryData is passed from the welcome/discovery
 * flow) and shapes it into the working_draft.user_inputs.intent contract.
 *
 * Pre-strategist discovery captures: campaignContext (occasion), offer,
 * hasDeadline + deadline, summary. The strategist consumes this on first
 * turn so it doesn't re-ask what the user already told the discovery flow.
 *
 * Pure function — no I/O. Caller passes the already-loaded conversation row.
 *
 * Returns null when discovery wasn't captured or is malformed.
 */

/**
 * @typedef {Object} Intent
 * @property {string | null} primary_kpi — not captured by discovery flow today
 * @property {string | null} target_outcome — discovery.summary
 * @property {string | null} deadline — ISO date or null
 * @property {string | null} occasion — discovery.campaignContext
 * @property {string | null} offer — discovery.offer
 */

/**
 * @param {{ conversation: { metadata?: any } | null }} args
 * @returns {Intent | null}
 */
export function loadDiscoveryIntent({ conversation }) {
  const discovery = conversation?.metadata?.discovery_intent;
  if (!discovery || typeof discovery !== "object") return null;

  // Defensive: discovery may have been written in different shapes across
  // build phases. Normalize to the Intent contract.
  return {
    primary_kpi: null,
    target_outcome: typeof discovery.summary === "string" ? discovery.summary : null,
    deadline: typeof discovery.deadline === "string" ? discovery.deadline : null,
    occasion: typeof discovery.campaignContext === "string" ? discovery.campaignContext : null,
    offer: typeof discovery.offer === "string" ? discovery.offer : null,
  };
}
