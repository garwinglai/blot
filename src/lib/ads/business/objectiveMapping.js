/**
 * Central objective mapping — single source of truth for translating
 * between Blot-normalized objectives and platform-native formats.
 */

export const BLOT_OBJECTIVES = ["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"];

export const BLOT_TO_META = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export const META_TO_BLOT = {
  OUTCOME_SALES: "SALES",
  OUTCOME_LEADS: "LEADS",
  OUTCOME_TRAFFIC: "TRAFFIC",
  OUTCOME_AWARENESS: "AWARENESS",
  OUTCOME_ENGAGEMENT: "ENGAGEMENT",
};

// Future: Google Ads mapping
// export const BLOT_TO_GOOGLE = { SALES: "MAXIMIZE_CONVERSIONS", ... };

export function toPlatformObjective(blotObjective, platform = "meta") {
  if (platform === "meta") return BLOT_TO_META[blotObjective] || "OUTCOME_LEADS";
  return blotObjective;
}

export function toBlotObjective(platformObjective) {
  return META_TO_BLOT[platformObjective] || platformObjective;
}

/** Normalize any objective format (Blot or Meta) to Meta format. */
export function toMetaObjective(obj) {
  if (!obj) return "OUTCOME_LEADS";
  const upper = obj.toString().toUpperCase();
  return upper.startsWith("OUTCOME_") ? upper : `OUTCOME_${upper}`;
}

// The upper-funnel objectives: their result is a click / engagement / view /
// reach, NOT a sale or a lead. They carry NO conversion value, so break-even,
// target CPA, and expected CPA are meaningless for them — buildUpperFunnelPlan
// returns those fields null on purpose. This is the single gate every layer
// downstream uses to decide whether cost-per-sale math applies; keep it here so
// the plan pipeline and the emit path can't drift apart on which objectives
// have a CPA bar. Accepts either format (Blot short or Meta OUTCOME_).
const UPPER_FUNNEL_OBJECTIVES = new Set(["TRAFFIC", "AWARENESS", "ENGAGEMENT"]);

export function isUpperFunnelObjective(obj) {
  if (!obj) return false;
  const upper = obj.toString().toUpperCase().replace(/^OUTCOME_/, "");
  return UPPER_FUNNEL_OBJECTIVES.has(upper);
}
