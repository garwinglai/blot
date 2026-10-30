/**
 * What a pause or resume card says, by what it acts on. The card used to read "Resume this
 * campaign" and "Ads start delivering again" while it turned on ONE AD inside a campaign that
 * stayed paused (dogfood, 2026-10-29), which promises delivery that will not happen.
 */

const NOUN = { campaign: "campaign", adset: "ad set", ad: "ad" };
const noun = (entityType) => NOUN[entityType] || "campaign";

export function statusVerb(actionType, entityType) {
  if (actionType === "pause") return `Pause this ${noun(entityType)}`;
  if (actionType === "resume") return entityType === "ad" ? "Turn this ad back on" : `Resume this ${noun(entityType)}`;
  return null;
}

/** `parentPaused`: "campaign" | "ad set" | null, read from Meta by resume_entity. */
export function statusSummary(actionType, entityType, parentPaused = null) {
  const n = noun(entityType);
  if (actionType === "pause") return `This ${n} stops delivering. Turn it back on anytime.`;
  if (actionType === "resume") {
    return parentPaused
      ? `Turns this ${n} on. It stays off until the ${parentPaused} is on too.`
      : `This ${n} starts delivering again.`;
  }
  return null;
}
