/**
 * Everything true about a campaign that does NOT block its launch, in one shape, from one place.
 *
 * Why this exists: Blot answered "is this ready?" in four places at three different times. The
 * pixel-event warning only appeared after the owner clicked Launch. The landing-page result was
 * frozen at plan-build and went stale the moment they edited the destination. The Instagram
 * warning lived at push only. Nothing knew the whole picture, so Review could say "All clear"
 * while a check it couldn't see was holding something serious.
 *
 * So: one builder, called when the owner opens Review, returning
 *   advisories — real, costly, NOT blocking. The owner decides.
 *   verified    — what Blot checked and found fine. The receipts, and the only trace a passing
 *                 check leaves anywhere.
 *
 * Blockers stay where they are (the launch-checks gates own those, each with its own fix-it UI).
 * Push keeps running its own copy at click time, because things change between Review and the
 * click — but it should now be confirming what the owner already saw, never breaking news.
 *
 * Adding the next check means adding one entry here, not a fifth system.
 */

import { checkOptimizationEventTracked } from "./preLaunchChecks";
import { planNeedsPixel } from "./planNeedsPixel";
import { resolveInstagramIdentity } from "./instagramIdentity";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { relativeTime } from "@/lib/utils/dateFormat";
import { destinationKey, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";

const INSTAGRAM_CONNECT_STEPS = [
  "Go to Settings and connect your Instagram account.",
  "If Instagram is already linked to your Facebook Page, reconnect Meta Ads there so Blot picks it up.",
  "Or launch now. Blot will run your Instagram ads using your Facebook Page identity.",
];

const INSTAGRAM_LINK_STEPS = [
  "In Meta Business Settings, open the Facebook Page these ads run from.",
  "Under that Page's linked Instagram accounts, connect your Instagram account.",
  "Reconnect Meta Ads in Settings so Blot picks up the linked account.",
  "Or launch now. Blot will run your Instagram ads using your Facebook Page identity.",
];

const PAGE_UNREADABLE = {
  unreachable: "Blot couldn't open it. That can mean the page is down, or just that it blocks automated visits.",
  empty: "The page loaded but had no readable text on it.",
  not_a_web_page: "That destination isn't a normal web address Blot can open.",
  unjudged: "Blot opened the page but couldn't finish reading it.",
};

// Did the owner point the ads somewhere else AFTER Blot read the page? The stored result is a
// snapshot from plan-build, so without this the Review page confidently reports on a page these
// ads no longer go to. Compared on destinationKey so a trailing slash or a hash isn't a change.
function destinationMovedTo(planData, check) {
  const current = getPlanLandingUrl(planData);
  // No current URL means push falls back to the homepage, which is what the check read anyway.
  if (!current || !check?.url) return null;
  const now = normalizeWebUrl(current);
  return destinationKey(now) === destinationKey(check.url) ? null : now;
}

// Two model-written sentences into one line, without assuming either does or doesn't end in a
// full stop.
function joinSentences(a, b) {
  const first = String(a || "").trim().replace(/[.!?]+$/, "");
  const second = String(b || "").trim();
  if (!first) return second;
  if (!second) return first;
  return `${first}. ${second}`;
}

function destinationEntries(planData) {
  const check = planData?.destination_check;
  if (!check?.url) return { advisories: [], verified: [] };

  const movedTo = destinationMovedTo(planData, check);
  if (movedTo) {
    return {
      advisories: [{
        id: "destination_changed",
        title: "Your ads now point somewhere Blot hasn't read",
        why: `Blot checked ${check.url} when it built this plan, but these ads now go to ${movedTo}. Whatever it found before doesn't describe the new page.`,
        steps: [`Open ${movedTo} and confirm it sells what these ads promise.`],
      }],
      verified: [],
    };
  }

  if (check.status === "clean") {
    return {
      advisories: [],
      verified: [{
        id: "landing_page",
        title: "Your landing page",
        // The receipt for a check the owner can't otherwise see. Every build reads the page now,
        // so there is only ever one thing this can say.
        detail: "It sells what these ads promise. Nothing stood out.",
        url: check.url,
      }],
    };
  }

  const unreadable = PAGE_UNREADABLE[check.status];
  if (unreadable) {
    return {
      advisories: [{
        id: "destination_unreadable",
        title: "Blot couldn't finish checking your landing page",
        why: `${unreadable} It isn't proof of a problem, but nobody has confirmed this page works.`,
        steps: [`Open ${check.url} yourself and confirm it loads and sells what these ads promise.`],
        url: check.url,
      }],
      verified: [],
    };
  }

  const findings = check.findings || [];
  return {
    advisories: [{
      id: "destination_findings",
      title: `${findings.length} thing${findings.length === 1 ? "" : "s"} to fix on your landing page`,
      // No URL in the prose: the row renders `url` as its own link right below this line, and
      // printing a long product URL twice in three lines is most of what the card looks like.
      why: "Blot read this page before building the plan.",
      // The model writes each half as a sentence, so it already ends in punctuation — joining
      // with ". " gave every finding a double full stop on the Review step.
      steps: findings.map((f) => joinSentences(f.issue, f.fix)),
      url: check.url,
    }],
    verified: [],
  };
}

/**
 * @param {Object} params
 * @param {Object} params.planData               the plan being reviewed
 * @param {Object|null} params.integration       the meta user_integrations row
 * @param {Object|null} [params.instagramIntegration] the instagram row, for identity resolution
 * @param {string|null} [params.pixelId]         the pixel this plan will launch on, when resolved
 * @returns {Promise<{ advisories: Array, verified: Array }>}
 */
export async function buildPreLaunchAdvisories({ planData, integration, instagramIntegration = null, pixelId = null, skipPixelEventAdvisory = false }) {
  const advisories = [];
  const verified = [];

  // ── The pixel is blind to the event this campaign optimizes for ──
  // The most expensive silent failure Blot can catch: Meta optimizes for whatever the pixel
  // reports, so the entire budget can chase the wrong action while every gate reads green.
  // The check is deliberately quiet when unsure (call failed, pixel cold, event present), so
  // anything it returns is a confirmed blind spot.
  if (pixelId && integration?.access_token && !skipPixelEventAdvisory) {
    try {
      const warning = await checkOptimizationEventTracked(
        planData, planNeedsPixel(planData).objective, pixelId, integration.access_token,
      );
      if (warning) {
        advisories.push({
          id: warning.type,
          title: warning.title,
          why: warning.reason,
          steps: warning.steps || [],
          // The pixel's own event names, so the Review page can offer them as a
          // pick instead of leaving the owner to guess which one Meta needs.
          candidates: warning.candidates || [],
          currentEvent: planData?.optimization_custom_event || null,
        });
      } else {
        verified.push({ id: "pixel_event", title: "Your pixel", detail: "It's recording the conversion this campaign optimizes for." });
      }
    } catch (err) {
      // Never let a reporting call break the Review page.
      console.error("[preLaunchAdvisories] optimization-event check failed:", err?.message);
    }
  }

  // ── Instagram identity ──
  // Was push-only, so the owner met it as a dialog after committing. Pure function, no API call,
  // so surfacing it here costs nothing.
  const igIdentity = resolveInstagramIdentity({
    metaMetadata: integration?.metadata,
    instagramIntegration,
    pageId: planData?.identity?.page_id || integration?.metadata?.page_id || null,
  });
  if (igIdentity.status === "ig_wrong_page") {
    advisories.push({
      id: "instagram_identity",
      title: "Instagram isn't linked to your ads Page",
      why: "Your connected Instagram account isn't linked to the Facebook Page these ads run from, so Meta can't use it. Link it for a clickable Instagram profile, or launch now and Blot will run your Instagram ads under your Facebook Page identity.",
      steps: INSTAGRAM_LINK_STEPS,
    });
  } else if (igIdentity.status === "no_ig") {
    advisories.push({
      id: "instagram_identity",
      title: "No Instagram account connected",
      why: "Your ads still run on Instagram using your Facebook Page as the profile, but the profile name won't be clickable. Connect an Instagram account for a clickable profile, or launch as is.",
      steps: INSTAGRAM_CONNECT_STEPS,
    });
  }

  // ── The page these clicks land on ──
  const destination = destinationEntries(planData);
  advisories.push(...destination.advisories);
  verified.push(...destination.verified);

  return { advisories, verified };
}
