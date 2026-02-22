/**
 * Supported objectives — block app promotion; all others pass.
 * App installs will be supported in the future.
 */

const UNSUPPORTED_OBJECTIVES = ["OUTCOME_APP_PROMOTION"];

const APP_MESSAGE =
  "We don't support app campaigns right now, but we will in the future. " +
  "In the meantime, you can run campaigns for sales, leads, traffic, awareness, or engagement.";

/**
 * @param {object} draft - { objective }
 * @returns {{ pass: boolean, error?: string, suggestion?: string }}
 */
export function supportedObjectives(draft) {
  const objective = draft?.objective || "";
  if (UNSUPPORTED_OBJECTIVES.includes(objective)) {
    return {
      pass: false,
      error: APP_MESSAGE,
      suggestion: "Try sales, leads, traffic, awareness, or engagement instead.",
    };
  }
  return { pass: true };
}
