/**
 * Phase transition detection for campaign lifecycle.
 * Runs in the daily cron pipeline after health scoring.
 *
 * Phases: learning → optimizing → scaling → paused
 * Source: Meta Help 112167992830700 (50 events / 7 days = exit learning)
 */

const LEARNING_EXIT_EVENTS = 50;

/**
 * Detect if a campaign should transition to a new phase.
 * @param {{ weeklyConversions: number, deliveryStatus: string|null, hasScaleAction: boolean }} campaignData
 * @param {string} currentPhase
 * @returns {string|null} New phase, or null if no transition.
 */
export function detectPhaseTransition(campaignData, currentPhase) {
  const { weeklyConversions = 0, deliveryStatus, hasScaleAction = false } = campaignData;

  // Any → paused: campaign delivery stopped
  const pausedStatuses = new Set(["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "DELETED"]);
  if (deliveryStatus && pausedStatuses.has(deliveryStatus.toUpperCase())) {
    return currentPhase !== "paused" ? "paused" : null;
  }

  // paused → learning: campaign reactivated (restart learning)
  if (currentPhase === "paused" && deliveryStatus) {
    const activeStatuses = new Set(["ACTIVE", "LEARNING", "LEARNING_LIMITED"]);
    if (activeStatuses.has(deliveryStatus.toUpperCase())) {
      return "learning";
    }
  }

  // learning → optimizing: 50+ events/week AND not in learning/learning_limited
  if (currentPhase === "learning") {
    const stillLearning = deliveryStatus && ["LEARNING", "LEARNING_LIMITED"].includes(deliveryStatus.toUpperCase());
    if (weeklyConversions >= LEARNING_EXIT_EVENTS && !stillLearning) {
      return "optimizing";
    }
  }

  // optimizing → scaling: a budget scale action has been initiated
  if (currentPhase === "optimizing" && hasScaleAction) {
    return "scaling";
  }

  return null;
}
