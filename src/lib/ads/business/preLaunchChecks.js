/**
 * Pre-launch validation — gate before pushing a plan to Meta.
 *
 * Blockers prevent the push entirely (user must fix before continuing).
 * Warnings are informational (push proceeds, but user is informed).
 *
 * Current checks:
 *   - Sales/conversion campaigns require an active pixel
 *   - Pixel must be firing (not stale or cold_start)
 *
 * This runs at push time, not plan generation time.
 * The plan is never blocked — only the launch.
 */

import { getPixelsForAdAccount, computePixelStatus } from "@/services/meta/pixel";
import { resolvePixel, checkPixelHealth } from "./pixelResolution";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";

const PIXEL_REQUIRED_OBJECTIVES = ["SALES", "OUTCOME_SALES", "LEADS", "OUTCOME_LEADS"];

const REMEDIATION_STEPS = {
  missing: [
    "Go to Meta Events Manager and create a pixel for your ad account.",
    "Install the pixel on your website (use Meta's partner integrations for Shopify, WordPress, etc.).",
    "Verify it fires by visiting your site and checking Events Manager for activity.",
  ],
  cold_start: [
    "Your pixel exists but has never fired. This usually means it's not installed on your website.",
    "Go to Meta Events Manager, select your pixel, and follow the installation instructions.",
    "After installing, visit your website to trigger a test event.",
    "Come back here once Events Manager shows recent activity.",
  ],
  stale: [
    "Your pixel hasn't fired in over 48 hours. It may have been removed or broken by a site update.",
    "Check your website's source code or tag manager to confirm the pixel is still installed.",
    "Visit your site and check Meta Events Manager for new activity.",
    "If using a Shopify/WordPress plugin, verify the integration is still active.",
  ],
};

/**
 * Run all pre-launch checks for a plan.
 * @param {Object} planData - plan_data from campaign_plans
 * @param {Object} meta - { accessToken, adAccountId }
 * @returns {Promise<{ pass: boolean, blockers: Array<{type, title, reason, steps}>, warnings: Array<{type, message}>, pixelResolution: Object|null }>}
 */
export async function runPreLaunchChecks(planData, { accessToken, adAccountId }) {
  const blockers = [];
  const warnings = [];
  let pixelResolution = null;

  const objective = planData.objective || "";
  const needsPixel = PIXEL_REQUIRED_OBJECTIVES.includes(objective);

  if (needsPixel && accessToken && adAccountId) {
    try {
      const pixels = await getPixelsForAdAccount(accessToken, adAccountId);
      const landingPage = getPlanLandingUrl(planData);
      const resolution = resolvePixel(pixels, landingPage);
      const health = checkPixelHealth(resolution, computePixelStatus);
      pixelResolution = { ...resolution, health };

      if (!health.healthy) {
        // Cold-start (never fired) and stale (no recent fires) are common when
        // the user hasn't run ads yet — surface as a warning, not a blocker,
        // so the user can launch and let traffic prove the pixel out.
        // "missing" (no pixel exists at all) stays a hard blocker because the
        // ad set won't even create without one.
        const downgradeable = health.status === "cold_start" || health.status === "stale";
        const entry = {
          type: "pixel",
          title: health.status === "missing" ? "No pixel found" : "Pixel not active",
          reason: health.reason,
          steps: REMEDIATION_STEPS[health.status] || [],
        };
        if (downgradeable) {
          warnings.push(entry);
        } else {
          blockers.push(entry);
        }
      }
    } catch (err) {
      console.error("[PreLaunch] Pixel check failed:", err.message);
      warnings.push({
        type: "pixel_check_failed",
        message: "Could not verify pixel status. Check your Meta connection.",
      });
    }
  } else if (needsPixel && (!accessToken || !adAccountId)) {
    blockers.push({
      type: "no_meta_connection",
      title: "Meta not connected",
      reason: "A Meta connection is required to push Sales campaigns. Connect your Meta account in Settings.",
      steps: ["Go to Settings and connect your Meta ad account."],
    });
  }

  return {
    pass: blockers.length === 0,
    blockers,
    warnings,
    pixelResolution,
  };
}
