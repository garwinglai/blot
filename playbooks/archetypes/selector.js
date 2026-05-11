/**
 * Archetype selector — deterministic decision tree picking ONE archetype
 * from the v0 library based on context + user inputs. AI does NOT pick;
 * AI articulates WHY this archetype for THIS user.
 *
 * Algorithm:
 *   1. Pre-marshal inputs from working_draft + computed target_cpa.
 *   2. Run each archetype's applicability(inputs) → {fit, eligible, reasoning}.
 *   3. Filter to eligible archetypes; sort by fit descending; return top.
 *   4. Default to BROAD_ACQUISITION (always eligible, fit 0.5) if no other
 *      archetype scores higher.
 *
 * Returns the chosen archetype name + reasoning + the inputs used (for
 * audit log entry).
 */

import broadAcquisition from "./broadAcquisition";
import broadPlusRetention from "./broadPlusRetention";
import coldLaunch from "./coldLaunch";

export const ARCHETYPES = [broadPlusRetention, coldLaunch, broadAcquisition];

const ARCHETYPE_BY_NAME = Object.freeze(
  Object.fromEntries(ARCHETYPES.map((a) => [a.name, a])),
);

export function getArchetypeByName(name) {
  return ARCHETYPE_BY_NAME[name] || null;
}

/**
 * @typedef {Object} ArchetypeInputs
 * @property {number | null} cohort_size
 * @property {number | null} cohort_repeat_rate
 * @property {number | null} cohort_match_count
 * @property {number} daily_budget_cents
 * @property {number} target_cpa_cents
 * @property {number | null} duration_days
 * @property {string | null} launch_date
 * @property {boolean} has_meta_pixel
 * @property {number | null} pixel_purchase_events_28d
 * @property {boolean} [sac_active] — true when Meta's Special Ad Category
 *   regime applies (HOUSING / EMPLOYMENT / CREDIT / POLITICS / GAMBLING).
 *   Forces BROAD_PLUS_RETENTION ineligible (lookalikes blocked).
 */

/**
 * @typedef {Object} ArchetypeSelection
 * @property {string} archetype_name
 * @property {string} reasoning
 * @property {string} [reason_code] — surfaced from underlying gate (e.g. AdSetCountReason)
 * @property {ArchetypeInputs} inputs
 * @property {Array<{ name: string, fit: number, eligible: boolean, reasoning: string }>} considered
 */

/**
 * @param {ArchetypeInputs} inputs
 * @returns {ArchetypeSelection}
 */
export function selectArchetype(inputs) {
  const considered = ARCHETYPES.map((a) => {
    const result = a.applicability(inputs);
    return {
      name: a.name,
      fit: result.fit,
      eligible: result.eligible,
      reasoning: result.reasoning,
      reason_code: result.reason_code,
    };
  });

  const eligible = considered.filter((c) => c.eligible);
  eligible.sort((a, b) => b.fit - a.fit);

  // BROAD_ACQUISITION is always eligible (fit 0.5); never empty.
  const winner = eligible[0] || considered.find((c) => c.name === "BROAD_ACQUISITION");

  const result = {
    archetype_name: winner.name,
    reasoning: winner.reasoning,
    reason_code: winner.reason_code,
    inputs,
    considered,
  };
  console.log("[strategist:archetype]", JSON.stringify({
    selected: winner.name,
    reason_code: winner.reason_code,
    fit: winner.fit,
    considered: considered.map((c) => `${c.name}(fit=${c.fit},eligible=${c.eligible})`),
  }));
  return result;
}
