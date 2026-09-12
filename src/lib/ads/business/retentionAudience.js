/**
 * Who the second ad set talks to, and whether there should be one at all.
 *
 * ## ⚠️ BLOT HAS NO PIXEL RETARGETING, AND THE CODE FOR IT HAS BEEN SITTING THERE
 *
 * The only retention audience the planner can build is an UPLOADED customer list:
 * `buildAudienceAdSets` adds its second ad set only when
 * `customerListAudiences.past_customers_audience_id` exists. Most of these owners have
 * never uploaded one — and Meta needs roughly 1,000 rows at a ~40% match rate before a
 * list is usable at all — so the retention arm silently never appears.
 *
 * Meanwhile `getOrCreateWebsiteAudience` and `createWebsiteCustomAudience` are written,
 * tested and exported from the Meta services index with ZERO callers. Everyone running
 * ads has a pixel with traffic on it. That is the retention audience they actually have.
 *
 * ## ⚠️ A SECOND AD SET IS NOT FREE, AND THE ARITHMETIC DECIDES IT
 *
 * Meta needs ~50 conversions a week per ad set to leave the learning phase. Splitting a
 * budget that funds one ad set across two leaves both unreadable, so "we could retarget"
 * is not a reason to retarget. This module answers whether the spend can carry it, and
 * returns the reason either way so Blot can say it rather than just doing it.
 *
 * ## ⚠️ ONE AWARENESS WRITE, NOT TWO
 *
 * A retention audience has already met this business. Its ads belong at the aware end of
 * the ladder, and prospecting ads at the cold end. That is a FLOOR on the awareness the
 * creative already records — it is NOT a second awareness field. Two fields meaning
 * awareness is exactly the bug that left AWARENESS_GUIDANCE dead for months
 * (see [[project_campaign_strategy_loop]]); this returns a constraint the existing write
 * must respect.
 *
 * Pure. The caller creates the audience, and only after the owner has approved the plan.
 */

import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";

/** How many conversions a week one ad set needs before its numbers mean anything. */
export const LEARNING_CONVERSIONS_PER_WEEK = 50;

/**
 * How small a website audience can be and still be worth its own ad set.
 *
 * ⚠️ NOT META'S FLOOR, WHICH IS LOWER FOR DIRECT RETARGETING — this is the point below
 * which a separate ad set cannot deliver enough impressions to leave learning however
 * much budget it gets, so the split costs the prospecting arm for nothing.
 */
export const MIN_RETENTION_AUDIENCE = 1000;

export const RETENTION_SOURCE = {
  CUSTOMER_LIST: "customer_list",
  WEBSITE_VISITORS: "website_visitors",
  NONE: "none",
};

/**
 * The targeting sentinel a plan carries for an audience that does not exist yet.
 *
 * ⚠️ A DECLARED INTENT, NOT AN ID, AND THE TIMING IS THE POINT. Creating a custom
 * audience writes to the owner's ad account, which is exactly the kind of change this
 * product requires approval for. So the plan says WHAT it wants, the owner approves the
 * plan, and the push resolves it into a real audience. Same shape as the existing
 * `cold_prospecting` sentinel the push path already understands.
 */
export function websiteAudienceSentinel({ pixelId, retentionDays = 30 }) {
  return {
    source: RETENTION_SOURCE.WEBSITE_VISITORS,
    pixel_id: pixelId,
    retention_days: retentionDays,
    label: `Visited your site in the last ${retentionDays} days`,
  };
}

/** True for a targeting entry that still has to be turned into a real audience. */
export function isUnresolvedAudience(entry) {
  return Boolean(entry)
    && !entry.id
    && entry.source === RETENTION_SOURCE.WEBSITE_VISITORS
    && Boolean(entry.pixel_id);
}

/**
 * Which retention audience this account can actually build, and why.
 *
 * An uploaded list beats a website audience when both exist: a past CUSTOMER has bought,
 * a past VISITOR has only looked, and the two want different ads. Neither is invented —
 * absence returns NONE with a reason the owner can act on.
 *
 * @param {Object|null} args.customerList  the saved list row, with its Meta audience ids
 * @param {Object|null} args.pixel         {id, recency, status} from resolvePixelChoice
 */
export function resolveRetentionSource({ customerList = null, pixel = null } = {}) {
  const listId = customerList?.past_customers_audience_id || null;
  if (listId) {
    return {
      source: RETENTION_SOURCE.CUSTOMER_LIST,
      audience: { id: String(listId), role: "past_customers" },
      why: "They have uploaded a customer list, and people who have already bought want"
        + " different ads from people who only visited.",
    };
  }

  if (pixel?.id) {
    /**
     * ⚠️ A PIXEL THAT NEVER FIRED HAS NOBODY IN IT. The audience would be created,
     * accepted by Meta, and deliver nothing — which reads as a broken campaign rather
     * than an empty audience.
     */
    if (pixel.status === "cold_start" && pixel.recency === "never fired") {
      return {
        source: RETENTION_SOURCE.NONE,
        audience: null,
        why: "Their pixel has never fired, so a website audience built from it would be empty."
          + " Prospecting only until it has traffic.",
      };
    }
    return {
      source: RETENTION_SOURCE.WEBSITE_VISITORS,
      audience: websiteAudienceSentinel({ pixelId: pixel.id }),
      why: "No customer list has been uploaded, but their pixel has traffic — so the people who"
        + " already visited and did not buy are an audience they can reach today.",
    };
  }

  return {
    source: RETENTION_SOURCE.NONE,
    audience: null,
    why: "There is no customer list and no readable pixel, so there is nobody to retarget yet."
      + " Prospecting only, and say that rather than implying a retention arm exists.",
  };
}

/**
 * Can this budget carry a second ad set, or does the split make both unreadable?
 *
 * ⚠️ THE HONEST ANSWER IS USUALLY NO AT THESE BUDGETS, and saying so is worth more than
 * a retention arm that never exits learning. Returns null for `worth` when the
 * conversions are unknown — a guess here decides how the money is split.
 */
export function retentionIsWorthIt({
  weeklyConversions = null, audienceSize = null, source = RETENTION_SOURCE.NONE,
} = {}) {
  if (source === RETENTION_SOURCE.NONE) {
    return { worth: false, why: "There is no retention audience to run." };
  }

  if (Number.isFinite(audienceSize) && audienceSize < MIN_RETENTION_AUDIENCE) {
    return {
      worth: false,
      why: `That audience is about ${audienceSize} people, under the ~${MIN_RETENTION_AUDIENCE}`
        + " it needs to deliver enough impressions to leave the learning phase. A second ad set"
        + " would take budget off prospecting and never become readable.",
    };
  }

  if (!Number.isFinite(weeklyConversions)) {
    return {
      worth: null,
      why: "How many conversions a week this budget buys is not known yet, and that is what"
        + " decides whether a second ad set can leave the learning phase. Price the budget first.",
    };
  }

  const each = weeklyConversions / 2;
  if (each < LEARNING_CONVERSIONS_PER_WEEK) {
    return {
      worth: false,
      why: `This budget buys about ${Math.round(weeklyConversions)} conversions a week, so splitting`
        + ` it two ways leaves roughly ${Math.round(each)} in each — under the`
        + ` ~${LEARNING_CONVERSIONS_PER_WEEK} Meta needs to leave the learning phase. One ad set that`
        + " gets out of learning beats two that never do.",
    };
  }

  return {
    worth: true,
    why: `About ${Math.round(weeklyConversions)} conversions a week is enough to carry two ad sets`
      + ` past the ~${LEARNING_CONVERSIONS_PER_WEEK} learning threshold each.`,
  };
}

/**
 * The lowest awareness stage an ad in this ad set may sit at.
 *
 * ⚠️ A FLOOR ON THE EXISTING FIELD, NOT A NEW ONE. The creative already records
 * `awareness` per ad. Someone who has visited the site is not unaware of the problem or
 * of this product, so an "unaware" ad pointed at them is spending retargeting money to
 * teach someone what they already looked at. Prospecting has no floor: cold traffic is
 * where the unaware stages belong.
 */
export function awarenessFloorFor(source) {
  if (source === RETENTION_SOURCE.CUSTOMER_LIST) return "product_aware";
  if (source === RETENTION_SOURCE.WEBSITE_VISITORS) return "solution_aware";
  return null;
}

/** Is this ad's recorded awareness allowed in this ad set? */
export function awarenessFits(awareness, source) {
  const floor = awarenessFloorFor(source);
  if (!floor) return true;
  const at = AWARENESS_STAGES.indexOf(String(awareness || "").toLowerCase());
  // An unrecorded stage is not a violation — the creative path has its own fallback.
  if (at < 0) return true;
  return at >= AWARENESS_STAGES.indexOf(floor);
}
