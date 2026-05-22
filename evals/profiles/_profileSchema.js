/**
 * Profile fixture shape — every JSON profile in evals/profiles/ MUST match
 * this. The runners + checks all read these fields.
 *
 * Why a JS schema file (not a TS type): keep the suite pure JS + vitest-
 * friendly without adding a build step. The validate() function below is
 * the single source of truth.
 */

const STAGES = ["draft", "approved", "creatives_approved", "pushed"];

/**
 * Validate a profile fixture. Returns { valid, reason }.
 */
export function validateProfile(p) {
  if (!p || typeof p !== "object") return { valid: false, reason: "profile not an object" };
  if (typeof p.id !== "string") return { valid: false, reason: "id required" };
  if (typeof p.label !== "string") return { valid: false, reason: "label required" };
  if (!p.business || typeof p.business !== "object") {
    return { valid: false, reason: "business required" };
  }
  if (!p.business.industry) return { valid: false, reason: "business.industry required" };
  if (!p.intent || typeof p.intent !== "object") {
    return { valid: false, reason: "intent required" };
  }
  if (p.stage && !STAGES.includes(p.stage)) {
    return { valid: false, reason: `stage must be one of ${STAGES.join("/")}` };
  }
  return { valid: true, reason: null };
}

export const PROFILE_STAGES = STAGES;
