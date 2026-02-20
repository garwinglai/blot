/**
 * Campaign draft state machine — deterministic transitions.
 * TRANSITIONS[currentStatus][event] -> nextStatus
 */

export const DRAFT_STATUSES = [
  "intake",
  "clarify",
  "propose",
  "review",
  "edit",
  "confirm",
];

const TRANSITIONS = {
  intake: { clarify: "clarify", propose: "propose" },
  clarify: { intake: "intake", propose: "propose" },
  propose: { review: "review" },
  review: { edit: "edit", confirm: "confirm" },
  edit: { propose: "propose", review: "review" },
  confirm: {},
};

/**
 * @param {string} current
 * @param {string} event
 * @returns {string|null} next status or null if invalid
 */
export function transition(current, event) {
  const next = TRANSITIONS[current]?.[event];
  return next ?? null;
}

/**
 * @param {string} status
 * @returns {boolean}
 */
export function canTransitionTo(status, event) {
  return transition(status, event) != null;
}
