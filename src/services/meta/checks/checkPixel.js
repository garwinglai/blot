/**
 * Pre-launch gate: conversion pixel attached.
 *
 * Mirrors Meta's actual launch requirement: as long as a pixel EXISTS on the
 * ad account, the ad set can be created. Firing health (cold_start / stale)
 * affects optimization, not whether the campaign can launch — those nuances
 * surface as push-time warnings (preLaunchChecks.js), not here.
 *
 * Whether a pixel is required is decided by the plan's own structure
 * (planNeedsPixel) — not a hardcoded objective list.
 *
 * Severity:
 *   - not required                              → soft (filtered out of UI)
 *   - required + Meta not connected             → hard, ok:false (always-visible row)
 *   - required + pixel exists                   → hard, ok:true
 *   - required + no pixel on ad account         → hard, ok:false (blocker)
 *   - required + fetch failed                   → hard, ok:true (don't block on Meta API hiccup)
 *
 * Gate schema (shared): { id, ok, severity, title, detail, cta, meta? }
 */

import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { resolvePixel } from "@/lib/ads/business/pixelResolution";
import { planNeedsPixel } from "@/lib/ads/business/planNeedsPixel";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";

const EVENTS_MANAGER_HREF = "https://www.facebook.com/events_manager2";

const MISSING_STEPS = [
  "Open Meta Events Manager and create a pixel for your ad account.",
  "Install it on your site (Shopify, WordPress and most platforms have a one-click integration).",
  "Visit your site, then confirm Events Manager shows activity.",
];

const TITLE = "Conversion pixel ready";

/**
 * @param {Object} args
 * @param {Object|null} args.planData - plan_data from campaign_plans
 * @param {Object|null} args.integration - user_integrations row (meta)
 * @returns {Promise<gate>}
 */
export async function checkPixel({ planData, integration }) {
  // Dev-only override: lets us exercise the "missing pixel" UI without an
  // empty Meta ad account. Set via SQL on user_integrations.metadata.
  // Never honored in production builds. Skipped when the integration row
  // already carries a pixel_id — that signals the user resolved the test
  // scenario by selecting a pixel, so we let real resolution run.
  if (
    process.env.NODE_ENV !== "production"
    && integration?.metadata?.__test_force_pixel_missing === true
    && !integration?.metadata?.pixel_id
  ) {
    return {
      id: "pixel",
      ok: false,
      severity: "hard",
      title: "No conversion pixel found",
      detail: "Create a pixel in Meta Events Manager and install it on your site before launching.",
      cta: { label: "Open Events Manager", href: EVENTS_MANAGER_HREF },
      meta: { status: "missing", steps: MISSING_STEPS },
    };
  }

  const { required, reason } = planNeedsPixel(planData);

  if (!required) {
    return {
      id: "pixel",
      ok: true,
      severity: "soft",
      title: "Conversion pixel — not required",
      detail: reason,
      cta: null,
    };
  }

  const accessToken = integration?.access_token || null;
  const adAccountId = integration?.ad_account_id || null;

  // Required, but Meta isn't connected yet. Mirrors funding_source's
  // cascade behavior: stays hard so the row always shows alongside the
  // others, with no CTA because the meta_account row owns the Connect Meta
  // action — duplicating it would be noise.
  if (!accessToken || !adAccountId) {
    return {
      id: "pixel",
      ok: false,
      severity: "hard",
      title: TITLE,
      detail: "Connect your Meta ad account so Blot can verify your conversion pixel.",
      cta: null,
    };
  }

  let resolution;
  try {
    const pixels = await getPixelsForAdAccount(accessToken, adAccountId);
    const landingPage = getPlanLandingUrl(planData);
    resolution = resolvePixel(pixels, landingPage);
  } catch (err) {
    console.error("[checkPixel] pixel fetch failed:", err?.message);
    // Don't block launch on a Meta API hiccup — the push-time check will
    // re-verify. Show the row as ok so the user has visibility.
    return {
      id: "pixel",
      ok: true,
      severity: "hard",
      title: TITLE,
      detail: "Couldn't verify pixel status right now. We'll re-check at launch.",
      cta: { label: "Open Events Manager", href: EVENTS_MANAGER_HREF },
    };
  }

  if (resolution.pixel) {
    return {
      id: "pixel",
      ok: true,
      severity: "hard",
      title: TITLE,
      detail: resolution.pixel.name
        ? `"${resolution.pixel.name}" is connected and ready to track conversions.`
        : "Your pixel is connected and ready to track conversions.",
      cta: null,
    };
  }

  return {
    id: "pixel",
    ok: false,
    severity: "hard",
    title: "No conversion pixel found",
    detail: "Create a pixel in Meta Events Manager and install it on your site before launching.",
    cta: { label: "Open Events Manager", href: EVENTS_MANAGER_HREF },
    meta: { status: "missing", steps: MISSING_STEPS },
  };
}
