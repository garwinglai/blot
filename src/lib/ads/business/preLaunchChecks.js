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
import { getPixelEventBreakdown, getPixelEventNames, conversionCandidates, likelyMatches, canonicalEvent } from "@/services/meta/pixelStats";
import { legalOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";
import { resolvePixel, checkPixelHealth } from "./pixelResolution";
import { planNeedsPixel } from "./planNeedsPixel";
import { getPlanLandingUrl, getPlanPixelId } from "@/lib/ads/plan/planAccessors";
import { resolveCityKeys } from "@/services/meta/geo/resolveCityKeys";
import { resolveAdSetOptimization } from "@/lib/ads/plan/resolveOptimization";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

// Human label for the event a conversion campaign optimizes for, used in the
// "pixel isn't tracking this event" warning.
const EVENT_LABELS = {
  PURCHASE: "purchase",
  LEAD: "lead",
  ADDTOCART: "add to cart",
  INITIATECHECKOUT: "checkout",
  COMPLETEREGISTRATION: "registration",
  VIEWCONTENT: "content view",
  SUBSCRIBE: "subscription",
  LANDINGPAGEVIEWS: "landing page view",
  LINKCLICK: "link click",
};

/**
 * Warn when a firing pixel has never recorded the event the campaign optimizes for.
 * A pixel that only fires PageView reads "active", but Meta optimizes for whatever
 * the pixel reports — so a Sales campaign on a purchase-blind pixel silently
 * optimizes for the wrong action. We warn ONLY on a confirmed signal: the breakdown
 * came back, the pixel fired something, and the target event's count is zero. A null
 * (call failed) or all-zero breakdown stays silent to avoid false alarms.
 *
 * Exported because the launch-checks route runs it too, so the owner sees this on the
 * REVIEW page instead of meeting it as a confirm dialog after clicking Launch. It is the
 * most expensive silent failure in the product — a whole budget spent optimizing for an
 * action the pixel never reports — and it was surfacing last. One implementation, two
 * callers; the caller decides when to ask, this decides what's true.
 *
 * @returns {Promise<Object|null>} a warning entry, or null.
 */
export async function checkOptimizationEventTracked(planData, objective, pixelId, accessToken) {
  /**
   * ⚠️ THIS USED TO HARDCODE "LEAD" FOR EVERY LEADS CAMPAIGN, discarding the
   * plan's own choice. A signup-led business that correctly optimised on
   * CompleteRegistration was still checked against a form-fill LEAD, so doing
   * the right thing looked like a failure and the gate never closed. Read what
   * the plan actually chose; fall back only when it named nothing.
   */
  /**
   * ⚠️ THIS USED TO HARDCODE "LEAD" FOR EVERY LEADS CAMPAIGN, discarding the
   * plan's own choice. A signup-led business that correctly optimised on
   * CompleteRegistration was still checked against a form-fill LEAD, so doing
   * the right thing looked like a failure and the gate never closed. Read the
   * plan's choice, but only when it is legal for this objective — a stale
   * PURCHASE left over from a Sales plan must still fall back to LEAD.
   */
  const expected = canonicalEvent(
    legalOptimizationEvent(objective, planData?.optimization_event),
  );

  const breakdown = await getPixelEventBreakdown(accessToken, pixelId);
  if (!breakdown) return null; // unknown — don't warn

  const totalFired = Object.values(breakdown).reduce((s, n) => s + n, 0);
  if (totalFired === 0) return null; // fired nothing — cold_start already covers this

  const targetCount = breakdown[canonicalEvent(expected)] || 0;
  if (targetCount > 0) return null; // it's tracking the event — all good

  const label = EVENT_LABELS[canonicalEvent(expected)] || "conversion";
  const a = /^[aeiou]/i.test(label) ? "an" : "a"; // "an add to cart", not "a add to cart"

  /**
   * ⚠️ SAY WHAT THE PIXEL IS ACTUALLY FIRING. This used to stop at "we haven't
   * seen a lead" and then guess at why — closing with "if you know it's
   * connected, you're safe to launch". For a pixel whose buttons fire CUSTOM
   * events (Lead | Try Free, 30 in 28 days) every word of that was true and the
   * conclusion was wrong: the owner did know it was connected, launched, and
   * Meta optimised for a standard event the pixel had never sent. The candidate
   * names were sitting in the same breakdown the warning was built from.
   */
  const named = conversionCandidates(await getPixelEventNames(accessToken, pixelId) || []);
  if (named.length) {
    // The sentence counts only the real look-alikes; the picker still offers
    // every event, because the owner knows which of their buttons is the one.
    const close = likelyMatches(named, label);
    const n = close.length;
    const lead = n
      ? `Your pixel is firing ${n === 1 ? "an event" : `${n} events`} that look${n === 1 ? "s" : ""} like ${a} ${label}` +
        ` (${close.slice(0, 3).map((e) => `${e.name}, ${e.count} in 28 days`).join("; ")})`
      : `Your pixel is firing ${named.length} other event${named.length === 1 ? "" : "s"}`;
    return {
      type: "pixel_event",
      candidates: named,
      title: n ? `Your pixel tracks a different name for ${label}s` : `Your pixel has no standard ${label} event`,
      reason:
        `${lead}, but not the standard ${label} event this campaign optimizes for. Meta matches the ` +
        `name exactly, so it will never count ${n === 1 ? "that one" : "those"}. Pick which event counts ` +
        `as your ${label}, or leave it and Meta keeps waiting for a ${label} that may never arrive.`,
      steps: [],
    };
  }

  return {
    type: "pixel_event",
    candidates: [],
    // Short words, short sentences, and a fact instead of an alarm. The pixel IS
    // working; we just haven't seen the one event this campaign gets graded on,
    // and a brand-new pixel looks exactly like a broken one from here. So the
    // last sentence is the whole point: the owner knows which it is, and they
    // are safe to go.
    title: `Your pixel hasn't seen ${a} ${label} yet`,
    reason: `Your pixel works. It just hasn't sent Meta ${a} ${label} in the last 28 days. Meta learns from what your pixel sends, so your ads could chase the wrong thing. If your pixel is new, or you know it's connected, you're safe to launch.`,
    steps: [
      `Open Meta Events Manager. Check your pixel gets ${label} events.`,
      "On Shopify or a site builder? Check the event is turned on in its Meta setup.",
      "Or make one on your site, then come back and launch.",
    ],
  };
}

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
 * Is this plan's location still unsettled?
 *
 * ⚠️ THIS IS THE CHECKPOINT THE WHOLE GEO CHANGE HANGS ON. Blot now builds the
 * draft and the creative for a local business whose address it never got, because
 * blocking there meant the owner got nothing at all to look at. The bill for that
 * is this check: an unresolved location must stop the LAUNCH, every time, because
 * the alternative is a campaign that either targets nothing or (before this
 * change) quietly targeted all fifty states.
 *
 * Two shapes count as unresolved: the explicit flag translateAdSet stamps, and a
 * targeting block with no country, region, city or radius in it at all — belt and
 * braces, since an empty geo reaching Meta is a failed push at best.
 */
function planGeoUnresolved(planData) {
  const adSets = [];
  if (Array.isArray(planData?.ad_sets)) adSets.push(...planData.ad_sets);
  if (Array.isArray(planData?.audience?.ad_sets)) adSets.push(...planData.audience.ad_sets);
  if (Array.isArray(planData?.campaigns)) {
    for (const c of planData.campaigns) if (Array.isArray(c.ad_sets)) adSets.push(...c.ad_sets);
  }
  if (!adSets.length) return false;

  return adSets.some((a) => {
    const t = a?.targeting || {};
    const g = t.geo_locations || t;
    if (t.geo_unresolved || g.geo_unresolved) return true;
    const has = (k) => Array.isArray(g[k]) && g[k].length > 0;
    return !has("countries") && !has("regions") && !has("cities") && !has("custom_locations");
  });
}

/** Every city entry across the plan's ad sets, deduped by name. */
function planCities(planData) {
  const adSets = [];
  if (Array.isArray(planData?.ad_sets)) adSets.push(...planData.ad_sets);
  if (Array.isArray(planData?.audience?.ad_sets)) adSets.push(...planData.audience.ad_sets);
  if (Array.isArray(planData?.campaigns)) {
    for (const c of planData.campaigns) if (Array.isArray(c.ad_sets)) adSets.push(...c.ad_sets);
  }
  const seen = new Map();
  for (const a of adSets) {
    const g = a?.targeting?.geo_locations || a?.targeting || {};
    for (const c of g.cities || []) {
      const name = c?.name || "";
      // Already carrying a key — the picker resolved it, nothing to check.
      if (c?.key || !name) continue;
      if (!seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), c);
    }
  }
  return [...seen.values()];
}

const CITY_STEPS = [
  "Open the Review page for this campaign.",
  "In the Region row, remove the city Meta didn't recognise and pick one from the suggestions.",
  "Launch again once every city resolves.",
];

const GEO_STEPS = [
  "Open the Review page for this campaign.",
  "In the Region row, enter your business address for radius targeting, or pick the cities you serve.",
  "Launch again once the region shows a location.",
];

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
 * A PlanSetupError → a review blocker the owner can act on.
 *
 * ⚠️ KEYED ON `code`, NEVER ON THE MESSAGE. The messages are written for a human
 * and will be reworded; matching them by substring would silently stop blocking
 * the day someone improves the wording. An unknown code still blocks, carrying
 * the raw message — a launch requirement nobody has written review copy for yet
 * must not become a launch requirement nobody enforces.
 */
const SETUP_BLOCKERS = {
  lead_form_missing: {
    title: "Instant Form isn't finished",
    steps: [
      "Open the Creatives tab for this campaign.",
      "Finish the Instant Form so it has its questions and a privacy policy link.",
      "Launch again once the form is saved.",
    ],
  },
  page_missing: {
    title: "No Facebook Page connected",
    steps: [
      "Go to Settings and connect the Facebook Page these ads should run from.",
      "Launch again once the Page is connected.",
    ],
  },
  pixel_missing_sales: {
    title: "Sales campaigns need a pixel",
    steps: [
      "Open the Review page for this campaign.",
      "Use \"Set up pixel\" to pick the pixel that tracks your purchases.",
      "Launch again once the pixel row shows ready.",
    ],
  },
  pixel_missing_leads: {
    title: "Website leads need a pixel",
    steps: [
      "Open the Review page for this campaign.",
      "Use \"Set up pixel\" to pick the pixel on your landing page, or switch this ad set to an Instant Form.",
      "Launch again once the pixel row shows ready.",
    ],
  },
};

export function setupBlockerFor(err) {
  if (!err) return null;
  const code = err.code || "";
  const known = SETUP_BLOCKERS[code];
  return {
    type: code ? `setup_${code}` : "setup",
    title: known?.title || "This campaign isn't ready to launch",
    reason: err.message,
    steps: known?.steps || ["Open the Review page for this campaign and fix the item above."],
  };
}

/**
 * Run all pre-launch checks for a plan.
 * @param {Object} planData - plan_data from campaign_plans
 * @param {Object} meta - { accessToken, adAccountId, igIdentity, storedPixelId }
 * @param {Object} [meta.igIdentity] - resolveInstagramIdentity() result { status }
 * @param {string|null} [meta.storedPixelId] - account-level selection (user_integrations metadata); fallback for pre-pinning plans
 * @returns {Promise<{ pass: boolean, blockers: Array<{type, title, reason, steps}>, warnings: Array<{type, message}>, pixelResolution: Object|null }>}
 */
export async function runPreLaunchChecks(planData, { accessToken, adAccountId, igIdentity = null, storedPixelId = null, pageId = null }) {
  const blockers = [];
  const warnings = [];
  let pixelResolution = null;

  // Location first — it is the one blocker that is always knowable without a
  // single network call, and the one whose absence costs the most if it slips
  // through. A campaign that doesn't know where it runs cannot be launched.
  if (planGeoUnresolved(planData)) {
    blockers.push({
      type: "geo",
      title: "Campaign has no location yet",
      reason:
        "This campaign is set to run locally, but it doesn't have a location to target. "
        + "Add your business address to target a radius around it, or pick the cities you serve.",
      steps: GEO_STEPS,
    });
  }

  // ⚠️ RESOLVE CITIES HERE, NOT AT LAUNCH. A city typed by hand (or named by Blot)
  // carries only a name until Meta maps it to a key, and push throws when it
  // can't — which means a typo like "Atlantaa" survives all the way to the launch
  // click before anything notices. This does the same lookup at review, where the
  // owner is already looking at the Region row and can fix it in one edit. It
  // works without a connected ad account because resolveCityKeys falls back to
  // the app token.
  const cityEntries = planCities(planData);
  if (cityEntries.length) {
    try {
      const { unresolved } = await resolveCityKeys(accessToken, cityEntries);
      if (unresolved.length) {
        blockers.push({
          type: "geo_city",
          title: unresolved.length === 1
            ? `Meta doesn't recognise "${unresolved[0]}"`
            : `Meta doesn't recognise ${unresolved.length} of your cities`,
          reason:
            `Ads target cities by Meta's own list, and ${unresolved.map((c) => `"${c}"`).join(", ")} `
            + `${unresolved.length === 1 ? "isn't" : "aren't"} on it. Pick the city from the suggestions in the Region row so it maps to a real place.`,
          steps: CITY_STEPS,
        });
      }
    } catch (err) {
      // Never block a launch because a lookup failed — push re-checks and fails
      // loudly there if it truly can't resolve.
      console.warn("[PreLaunch] city resolution check failed:", err.message);
    }
  }

  const needsPixelResult = planNeedsPixel(planData);
  const needsPixel = needsPixelResult.required;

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

      // Pixel fires, but does it fire the event we're optimizing for? A PageView-only
      // pixel passes the health check above yet can't teach Meta to find buyers.
      // Only checked when the pixel is otherwise healthy (firing) — a cold/stale pixel
      // already carries its own warning and this would be redundant.
      if (resolution?.pixel && health?.healthy) {
        const eventWarning = await checkOptimizationEventTracked(
          planData, needsPixelResult.objective, resolution.pixel.id, accessToken
        );
        if (eventWarning) warnings.push(eventWarning);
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

  // ⚠️ ASK THE LAUNCH-TIME AUTHORITY WHETHER THIS PLAN COULD LAUNCH AT ALL.
  //
  // Everything above checks one named thing. This checks the actual question:
  // can push build a Meta payload out of every ad set in this plan? It answers by
  // running push's OWN resolver — the same function, not a mirror of it — so a
  // requirement can never be enforced at launch and missed at review.
  //
  // That split is not hypothetical. Dogfooded 2026-08-17: a Lolliday plan cleared
  // every check here and then died mid-push on `Ad set "Prospecting — Atlanta"
  // runs an Instant Form but has no form yet`. The condition was knowable the whole
  // time; nothing at review knew to ask. The owner clicks Launch and watches it
  // fail, which is the one moment they most need us to be right.
  //
  // Runs LAST because it needs the resolved pixel, and it needs the same pixel
  // push will use — checking against a different one would just move the
  // disagreement rather than end it. A bare ad set stands in for a campaign with
  // none, matching push's own pre-flight, so a leads plan still trips "no form yet".
  try {
    const resolvedPixelId = pixelResolution?.pixel?.id || getPlanPixelId(planData) || storedPixelId || null;
    for (const campaign of getCampaignsFromPlan(planData)) {
      const sets = campaign.ad_sets?.length ? campaign.ad_sets : [{}];
      for (const adSet of sets) {
        try {
          resolveAdSetOptimization(planData, adSet, { pixelId: resolvedPixelId, pageId });
        } catch (err) {
          const blocker = setupBlockerFor(err);
          // Only one blocker per distinct problem — a plan with four ad sets all
          // missing the same form should read as one thing to fix, not four.
          if (blocker && !blockers.some((b) => b.type === blocker.type && b.reason === blocker.reason)) {
            blockers.push(blocker);
          }
        }
      }
    }
  } catch (err) {
    // Reading the plan's shape failed, not a launch requirement. Push re-runs
    // this same pre-flight and fails loudly there, so never block on it here.
    console.warn("[PreLaunch] ad set setup check could not run:", err.message);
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
