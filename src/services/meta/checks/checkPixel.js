/**
 * Pre-launch gate: conversion pixel confirmed for THIS plan.
 *
 * Identity is resolved here (with the human), health is verified at push
 * (preLaunchChecks.js). The plan pins the pixel it was approved with; push
 * launches on exactly that pixel and never re-picks.
 *
 * Whether a pixel is required is decided by the plan's own structure
 * (planNeedsPixel) — not a hardcoded objective list.
 *
 * Severity:
 *   - not required                              → soft (filtered out of UI)
 *   - required + Meta not connected             → hard, ok:false (always-visible row)
 *   - required + pinned pixel still on account  → hard, ok:true
 *   - required + pinned pixel removed           → hard, ok:false (re-pick)
 *   - required + no pin, stored/single pixel    → hard + meta.autoSelect
 *       (launch-checks route persists the selection and flips the row ok —
 *        the user never sees a one-option picker)
 *   - required + no pin, 2+ pixels              → hard, ok:false (picker,
 *        meta.recommended pre-selects Blot's best guess)
 *   - required + no pixel on ad account         → hard, ok:false (blocker)
 *   - required + fetch failed                   → hard, ok:true (don't block on Meta API hiccup)
 *
 * Gate schema (shared): { id, ok, severity, title, detail, cta, meta? }
 */

import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { resolvePixel } from "@/lib/ads/business/pixelResolution";
import { planNeedsPixel } from "@/lib/ads/business/planNeedsPixel";
import { getPlanLandingUrl, getPlanPixelId } from "@/lib/ads/plan/planAccessors";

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

  let pixels;
  try {
    pixels = await getPixelsForAdAccount(accessToken, adAccountId);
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
      value: "Couldn't check right now. Re-checked at launch.",
      cta: { label: "Open Events Manager", href: EVENTS_MANAGER_HREF },
    };
  }

  if (pixels.length === 0) {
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

  // ── Pinned pixel: the plan carries the pixel it was approved with. The
  // gate verifies it still exists — it never swaps in a different one.
  const pinnedId = getPlanPixelId(planData);
  if (pinnedId) {
    const pinned = pixels.find((p) => p.id === pinnedId);
    if (pinned) return okGate(pinned);
    return {
      id: "pixel",
      ok: false,
      severity: "hard",
      title: "Pixel no longer on your ad account",
      detail: "The pixel this plan was approved with was removed from your ad account. Pick a replacement so tracking works.",
      cta: { label: "Set up pixel", href: null },
      meta: { status: "pinned_missing", recommended: recommend(pixels, planData) },
    };
  }

  // ── No pin yet. A previously stored account-level selection counts — ask
  // the launch-checks route to pin it into this plan (autoSelect). Same for
  // an account with exactly one pixel: there's no real choice to make.
  const storedId = integration?.metadata?.pixel_id || null;
  const stored = storedId ? pixels.find((p) => p.id === storedId) : null;
  if (stored) {
    return { ...okGate(stored), meta: { autoSelect: { pixel: stored, source: "stored_selection" } } };
  }
  if (pixels.length === 1) {
    return {
      id: "pixel",
      ok: false,
      severity: "hard",
      title: TITLE,
      detail: "Confirming your pixel…",
      cta: { label: "Set up pixel", href: null },
      meta: { autoSelect: { pixel: pixels[0], source: "single_account_pixel" } },
    };
  }

  // ── Multiple pixels, nothing chosen: the user decides, with Blot's best
  // guess pre-selected in the picker (recommendation, not a decision).
  return {
    id: "pixel",
    ok: false,
    severity: "hard",
    title: "Pick your conversion pixel",
    detail: `You have ${pixels.length} pixels on your ad account. Confirm which one tracks this campaign.`,
    cta: { label: "Set up pixel", href: null },
    meta: { status: "needs_choice", recommended: recommend(pixels, planData) },
  };
}

function okGate(pixel) {
  return {
    id: "pixel",
    ok: true,
    severity: "hard",
    title: TITLE,
    detail: pixel.name
      ? `"${pixel.name}" is connected and will track conversions for this campaign.`
      : "Your pixel is connected and will track conversions for this campaign.",
    value: pixel.name || pixel.id,
    cta: null,
    // current lets the green row's "Change pixel" picker pre-select the
    // pixel this plan is actually pinned to.
    meta: { current: { id: pixel.id } },
  };
}

// Best-guess pixel for the picker to pre-select. resolvePixel is a
// suggestion ranker here — the user's click is what pins it.
function recommend(pixels, planData) {
  const { pixel, matchType, domain } = resolvePixel(pixels, getPlanLandingUrl(planData));
  if (!pixel) return null;
  const reason =
    matchType === "domain" ? `Name matches your landing page (${domain})`
    : matchType === "recent" ? "Most recently active on your account"
    : null;
  return { id: pixel.id, reason };
}
