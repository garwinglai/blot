/**
 * Progress Calculator Utility
 *
 * Calculate onboarding progress based on missing fields
 */

/**
 * Calculate current step from missing info
 */
export function calculateProgress(missingInfo, totalSteps) {
  if (!missingInfo || !Array.isArray(missingInfo)) {
    return 0;
  }
  return totalSteps - missingInfo.length;
}
