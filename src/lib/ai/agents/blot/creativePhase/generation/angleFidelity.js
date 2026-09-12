/**
 * assessAngleFidelity — does a locked angle carry everything generation needs to
 * build the ad the user actually agreed to?
 *
 * The strategic decision (the angle: its hook, strategy, framework, buyer reason)
 * is discussed in chat and locked via lock_creative_angles. Storage keeps every
 * field, and buildAdPrompt reads them — BUT each field is optional, and when one
 * is absent, generation silently FALLS BACK: a missing hook is re-invented from a
 * generic move menu, a chosen-but-unbuilt framework quietly becomes HPPA, a
 * missing strategy leaves the copy with no lever. Those fallbacks are where a
 * chat agreement stops reaching the ad — the exact gap the offer bug exposed.
 *
 * This makes them VISIBLE instead of silent: given a locked angle, it returns the
 * gaps and the concrete EFFECT of each. It is a read, not a gate — nothing is
 * blocked (Blot never hard-rejects; the user decides). generateSingleAd logs the
 * gaps so a sparse lock surfaces in monitoring + dogfood, and the dogfood harness
 * reports fidelity across a plan's real locked angles.
 *
 * Pure + side-effect free so it's unit-testable without a model call or DB.
 */

import { frameworkForAngle } from "./frameworks.js";

const has = (v) => typeof v === "string" && v.trim().length > 0;

/**
 * @param {Object} angle - a locked angle (creative_cohort_drafts.creatives[].angle)
 * @returns {{ faithful: boolean, gaps: Array<{ field: string, severity: "high"|"medium"|"low", effect: string }> }}
 */
export function assessAngleFidelity(angle) {
  const gaps = [];
  const a = angle || {};

  // The approved HOOK is the single most damaging thing to lose: without it the
  // copy invents a generic opener from the move menu, discarding the exact line
  // the user signed off on (the "same bland opener every run" convergence).
  if (!has(a.hook)) {
    gaps.push({
      field: "hook",
      severity: "high",
      effect: "no locked hook — the copy invents a generic opener instead of the line the user approved",
    });
  }

  // A framework the angle chose but that has no slot list is silently swapped for the
  // one its awareness stage resolves to. Flag only a MEANINGFUL mismatch (ignore the
  // retired PAS default and an angle that already resolves to its own choice).
  //
  // ⚠️ THE SET THIS CATCHES SHRANK. BAB, PROOF_REVERSAL and OFFER_URGENCY are built now
  // and the awareness ladder routes to all three, so choosing one resolves to itself and
  // raises nothing. AIDA is what is left unbuilt.
  const chosen = has(a.body_framework) ? a.body_framework : null;
  const resolvedId = frameworkForAngle(a)?.id || null;
  if (chosen && chosen !== "PAS" && resolvedId && chosen !== resolvedId) {
    gaps.push({
      field: "body_framework",
      severity: "medium",
      effect: `chosen copy structure "${chosen}" has no slots built — the ad falls back to ${resolvedId}`,
    });
  }

  // The motivation lever the whole ad is supposed to attack.
  if (!has(a.angle_strategy)) {
    gaps.push({
      field: "angle_strategy",
      severity: "medium",
      effect: "no angle_strategy — the copy prompt has no motivation lever to steer every slot",
    });
  }

  // The distinct purchase driver this angle sells — lost from the prompt entirely
  // when absent (no fallback block renders).
  if (!has(a.buyer_reason)) {
    gaps.push({
      field: "buyer_reason",
      severity: "medium",
      effect: "no buyer_reason — the distinct purchase driver never reaches the copy prompt",
    });
  }

  // Lower stakes: the prompt shows the generic headline-strategy menu instead of
  // executing the one locked at angle time.
  if (!has(a.headline_strategy)) {
    gaps.push({
      field: "headline_strategy",
      severity: "low",
      effect: "no locked headline strategy — the prompt offers the generic menu instead of the approved one",
    });
  }

  return { faithful: gaps.length === 0, gaps };
}

/** Compact one-line summary of the gaps, for logs. Empty string when faithful. */
export function summarizeFidelityGaps(assessment) {
  if (!assessment || assessment.faithful) return "";
  return assessment.gaps.map((g) => `${g.field}(${g.severity})`).join(", ");
}
