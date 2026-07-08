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
import { planNeedsPixel } from "./planNeedsPixel";
import { getPlanLandingUrl, getPlanPixelId } from "@/lib/ads/plan/planAccessors";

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

const INSTAGRAM_CONNECT_STEPS = [
  "Go to Settings → Integrations and connect your Instagram account.",
  "If Instagram is already linked to your Facebook Page, reconnect Meta Ads there so Blot picks it up.",
  "Or launch now — Blot will run your Instagram ads using your Facebook Page identity.",
];

const INSTAGRAM_LINK_STEPS = [
  "In Meta Business Settings, open the Facebook Page these ads run from.",
  "Under the Page's Linked accounts (Instagram), connect your Instagram account to that Page.",
  "Reconnect Meta Ads in Settings so Blot picks up the linked account.",
  "Or launch now — Blot will run your Instagram ads using your Facebook Page identity.",
];

/**
 * Run all pre-launch checks for a plan.
 * @param {Object} planData - plan_data from campaign_plans
 * @param {Object} meta - { accessToken, adAccountId, igIdentity, storedPixelId }
 * @param {Object} [meta.igIdentity] - resolveInstagramIdentity() result { status }
 * @param {string|null} [meta.storedPixelId] - account-level selection (user_integrations metadata); fallback for pre-pinning plans
 * @returns {Promise<{ pass: boolean, blockers: Array<{type, title, reason, steps}>, warnings: Array<{type, message}>, pixelResolution: Object|null }>}
 */
export async function runPreLaunchChecks(planData, { accessToken, adAccountId, igIdentity = null, storedPixelId = null }) {
  const blockers = [];
  const warnings = [];
  let pixelResolution = null;

  const needsPixel = planNeedsPixel(planData).required;

  if (needsPixel && accessToken && adAccountId) {
    try {
      const pixels = await getPixelsForAdAccount(accessToken, adAccountId);

      // Identity was settled at review time — the plan pins the pixel the
      // user approved (falling back to the account-level selection for plans
      // written before pinning shipped). Push VERIFIES that pixel; it never
      // swaps in a different one. Only plans with no selection at all use
      // the resolvePixel heuristic, as a last-resort legacy fallback.
      const pinnedId = getPlanPixelId(planData) || storedPixelId || null;
      let resolution = null;
      if (pinnedId) {
        const pinned = pixels.find((p) => p.id === pinnedId);
        if (pinned) {
          resolution = { pixel: pinned, matchType: "pinned", domain: null };
        } else {
          blockers.push({
            type: "pixel",
            title: "Pixel missing from your ad account",
            reason: "The pixel this plan was approved with is no longer on your ad account. Pick a replacement on the Review page before launching.",
            steps: [
              "Open the Review page for this campaign.",
              "Use \"Set up pixel\" to pick a pixel that's on your ad account.",
              "Launch again once the pixel row shows ready.",
            ],
          });
        }
      } else {
        resolution = resolvePixel(pixels, getPlanLandingUrl(planData));
      }

      const health = resolution ? checkPixelHealth(resolution, computePixelStatus) : null;
      pixelResolution = resolution ? { ...resolution, health } : null;

      if (health && !health.healthy) {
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

  // Instagram identity: warn (never block — matches our no-hard-blocks rule)
  // when there's no real IG account linked to the ads Page. The user can connect
  // one for a clickable profile, or launch with the Facebook Page identity — on
  // confirm the push creates a Page-Backed Instagram account so IG ads still run.
  if (igIdentity?.status === "ig_wrong_page") {
    warnings.push({
      type: "instagram_identity",
      title: "Instagram not linked to your ads Page",
      reason:
        "Your connected Instagram account isn't linked to the Facebook Page these ads run from, so Meta can't use it. Link it to that Page for a clickable Instagram profile, or launch now and Blot will run your Instagram ads using your Facebook Page identity.",
      steps: INSTAGRAM_LINK_STEPS,
    });
  } else if (igIdentity?.status === "no_ig") {
    warnings.push({
      type: "instagram_identity",
      title: "No Instagram account connected",
      reason:
        "Your ads can still run on Instagram using your Facebook Page as the profile, but the profile name won't be clickable. Connect an Instagram account for a clickable profile and better engagement, or launch now with your Facebook Page identity.",
      steps: INSTAGRAM_CONNECT_STEPS,
    });
  }

  return {
    pass: blockers.length === 0,
    blockers,
    warnings,
    pixelResolution,
  };
}
