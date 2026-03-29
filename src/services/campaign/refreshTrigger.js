/**
 * Creative refresh trigger — bridges fatigue detection to creative direction.
 * When diagnosis detects creative fatigue, this builds a brief with new angles.
 * Pure function. Outputs a creative brief, does not generate creatives.
 */

import { HOOK_PATTERNS_BY_ANGLE, HEADLINE_FORMULAS } from "@/playbooks/creativePlaybooks";

const FATIGUE_RULE_KEYS = ["creative_fatigue", "frequency_fatigue", "ctr_decline"];

/**
 * Build a creative brief when fatigue is detected.
 * @param {{ diagnoses: Array<{ ruleKey: string }>, existingAngles?: string[], brandKit?: object }} params
 * @returns {{ shouldRefresh: boolean, brief?: { angles, hookPatterns, headlineFormulas, reason }, existingAngles: string[] }}
 */
export function buildCreativeBrief({ diagnoses = [], existingAngles = [], brandKit }) {
  const fatigueRules = diagnoses.filter((d) => FATIGUE_RULE_KEYS.includes(d.ruleKey));
  if (fatigueRules.length === 0) {
    return { shouldRefresh: false, existingAngles };
  }

  const allAngles = Object.keys(HOOK_PATTERNS_BY_ANGLE);
  const usedSet = new Set(existingAngles.map((a) => a.toLowerCase()));
  const availableAngles = allAngles.filter((a) => !usedSet.has(a));

  // If all angles exhausted, recycle least-recently-used ones
  const suggestedAngles = availableAngles.length >= 2
    ? availableAngles.slice(0, 3)
    : allAngles.slice(0, 3);

  const hookPatterns = suggestedAngles.flatMap((angle) => HOOK_PATTERNS_BY_ANGLE[angle] || []);
  const headlineFormulas = suggestedAngles.flatMap((angle) => HEADLINE_FORMULAS[angle] || []);

  const reasons = fatigueRules.map((d) => d.ruleKey.replace(/_/g, " ")).join(", ");

  return {
    shouldRefresh: true,
    brief: {
      angles: suggestedAngles,
      hookPatterns,
      headlineFormulas,
      reason: `Fatigue detected (${reasons}). Suggesting ${suggestedAngles.length} new angles: ${suggestedAngles.join(", ")}.`,
    },
    existingAngles,
  };
}
