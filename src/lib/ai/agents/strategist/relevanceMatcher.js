/**
 * AI Call A — Past-campaign relevance matcher.
 *
 * Given a list of the user's past Meta ad sets and the new campaign's intent,
 * decide which past ad sets resemble what we're about to launch and what role
 * each plays in the projection (CPM portable, CTR creative-coupled, CVR
 * product-specific).
 *
 * Architecture principles:
 *   - AI never does math. AI returns weights + role tags + reasoning.
 *     Deterministic code at the call site decides projection from those.
 *   - Pre-call filter (deterministic) trims the pool BEFORE invoking AI:
 *     age cap 365d, spend floor $50, learning-phase gate, top-20 by
 *     recency × spend. Saves AI tokens and prevents noise from polluting
 *     the relevance reasoning.
 *   - Stat-power gate (deterministic, post-AI): even when AI returns matches,
 *     the call-site engine validates that qualifying_events ≥ 50 (Meta's
 *     learning-phase exit threshold). Below that, fall through to Call B.
 *   - Force-use override: when user explicitly opts in, the learning-phase
 *     pre-filter is skipped. Range widens to worst-performing matched ad
 *     set's CPA at the call site to honor uncertainty.
 *   - Cache wrapper: same {past_data + intent + force_use} → same output.
 *     Invalidated on intent shift OR delta-poll-detected upstream change.
 */

import { createHash } from "crypto";
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { normalizeUrl } from "@/lib/ads/business/normalizeUrl";
import {
  HASHED_CACHE_TTL,
  readHashedCache,
  buildHashedCacheEntry,
} from "./contextCache";

// ── Schemas ──────────────────────────────────────────────────────────────

const RoleEnum = z.enum(["cpm_ctr_cvr", "cpm_ctr_only", "cpm_only", "exclude_for_projection"]);

export const RelevanceMatchResultSchema = z.object({
  match_quality: z.enum(["strong", "partial", "weak", "none"]),
  matched_ad_sets: z.array(z.object({
    ad_set_id: z.string(),
    weight: z.number().min(0).max(1),
    role: RoleEnum,
    reason: z.string().max(200),
  })),
  excluded_ad_sets: z.array(z.object({
    ad_set_id: z.string(),
    reason: z.string().max(200),
  })),
  total_matched_events: z.number().int().min(0),
  caveats: z.array(z.string().max(300)).default([]),
});

// ── Pre-call filter ───────────────────────────────────────────────────────

const MAX_AGE_DAYS = 365;
const MIN_SPEND_CENTS = 5000;       // $50 lifetime spend
const TOP_N_TO_AI = 20;
export const LEARNING_PHASE_EVENT_THRESHOLD = 50;

// Clean-segment fast-path threshold — when this many past ad sets share the
// same product + audience role + optimization event, we trust the rollup
// without invoking AI. Saves the Sonnet round-trip for the rare-but-real
// "mature account with homogeneous testing" case.
const CLEAN_SEGMENT_MIN_ADSETS = 5;

/**
 * Tier classification for matched past data — replaces the binary 50-event
 * cliff with three levels that account for both event count AND data
 * freshness. The downstream projection applies tier-specific range widening
 * and confidence labeling.
 *
 *   strong    — ≥100 events AND data is fresh/recent (≤90d). Use as-is,
 *               high confidence, observed range with no widening.
 *   moderate  — ≥50 events AND data ≤365d, OR ≥25 events AND fresh/recent.
 *               Use, moderate confidence, +25% widen on the high end.
 *   excluded  — anything else. Fall through to industry estimate.
 *
 * Returns the lowest qualifying tier (excluded if none match).
 */
export function classifyTier({ qualifyingEvents, recencyDays }) {
  if (qualifyingEvents >= 100 && recencyDays <= RECENCY_BANDS.recent) return "strong";
  if (qualifyingEvents >= 50 && recencyDays <= RECENCY_BANDS.very_stale) return "moderate";
  if (qualifyingEvents >= 25 && recencyDays <= RECENCY_BANDS.recent) return "moderate";
  return "excluded";
}

// Recency bands — exported for tier classification (Commit 3) so the gate
// thresholds and the weighting curve stay in lockstep.
export const RECENCY_BANDS = {
  fresh: 30,        // current auction conditions
  recent: 90,       // one quarter back, acceptable
  stale: 180,       // auction drift starts to bite
  very_stale: 365,  // different ad ecosystem
};

/** Recency decay — recent dominates. Tightened from prior curve to honor
 *  real Meta auction drift (iOS releases, attribution changes, competitor
 *  density shift quarterly). */
function recencyWeight(ageDays) {
  if (ageDays <= RECENCY_BANDS.fresh) return 1.0;
  if (ageDays <= RECENCY_BANDS.recent) return 0.8;
  if (ageDays <= RECENCY_BANDS.stale) return 0.5;
  if (ageDays <= RECENCY_BANDS.very_stale) return 0.2;
  return 0.05;
}

/**
 * Days since this ad set's data is "current as of."
 *
 * Currently-running campaigns (effective_status === "ACTIVE") return 0 —
 * their data reflects today's auction regardless of when the ad set started.
 * A 200-day-old still-running campaign with great recent week-of data is
 * fresh, not stale.
 *
 * Stopped campaigns prefer end_time, fall back to updated_time, then start.
 */
function recencyDaysFromAdset(adset) {
  if (adset?.effective_status === "ACTIVE") return 0;
  const last = adset?.dates_active?.end
    || adset?.updated_time
    || adset?.dates_active?.start;
  if (!last) return Infinity;
  const ms = new Date(last).getTime();
  if (!Number.isFinite(ms)) return Infinity;
  return Math.max(0, (Date.now() - ms) / 86400000);
}

/**
 * Map a Meta optimization_event enum to the conversion event_type slug used
 * on past ad set performance rows. Centralized so the pre-filter heuristic
 * AND the clean-segment fast-path agree on what counts as a match.
 */
function optEventToEventType(optEvent) {
  if (optEvent === "PURCHASE") return "purchase";
  if (optEvent === "LEAD" || optEvent === "LEAD_GENERATION") return "lead";
  if (optEvent === "COMPLETE_REGISTRATION") return "complete_registration";
  if (optEvent === "SUBSCRIBE") return "subscribe";
  return null;
}

/**
 * Extract the registered domain (e.g., "meetlumi.ai") from an arbitrary URL.
 * Strips "www." for stable comparison. Returns null on malformed input.
 */
function rootDomain(url) {
  if (!url || typeof url !== "string") return null;
  try {
    /**
     * ⚠️ THE SCHEME IS OPTIONAL BECAUSE THE FIELD THIS READS HAS NO SCHEME.
     *
     * The caller prefers `top_ad.normalized_landing_url`, and normalizeUrl stores
     * "shop.example.com/products/x" — host and path, no protocol. `new URL` throws on
     * that, this returned null, and the different-business rule below reads a null
     * domain as "not different". So every ad set carrying a normalized URL (which in
     * production is all of them) passed the check no matter whose site it pointed at.
     */
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`);
    return u.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Filter the candidate pool BEFORE sending to AI. Returns the trimmed array
 * + the excluded ad sets (with reasons) so the caller can include them in
 * the final output's excluded_ad_sets when AI doesn't see them.
 *
 * Rules:
 *   1. Age > 365d → exclude (stale)
 *   2. Lifetime spend < $50 → exclude (statistical noise)
 *   3. Domain-mismatch + wrong-event-type → exclude (no portable signal
 *      for cpm_ctr_cvr OR cpm_ctr_only; saves the AI call when the user's
 *      Meta account has leftover ad sets from a different business)
 *   4. Cap to top 20 by recency × spend
 *
 * @param {Array} pastAdSets
 * @param {boolean} forceUsePastData
 * @param {Object} [newCampaignIntent] — when provided, enables the domain +
 *   event-type heuristic (rule 3). Without it, only the universal rules fire.
 * @returns {{ kept: Array, excluded: Array<{ad_set_id, reason}> }}
 */
export function preFilterAdSets(pastAdSets, forceUsePastData = false, newCampaignIntent = null) {
  if (!Array.isArray(pastAdSets) || pastAdSets.length === 0) {
    return { kept: [], excluded: [] };
  }

  // Heuristic inputs (rule 3). When the intent provides both a product
  // landing URL and an optimization event, we can deterministically drop
  // ad sets whose data is unambiguously from a different business AND
  // a different funnel — nothing portable, AI would just confirm.
  const intentEventType = optEventToEventType(newCampaignIntent?.planned_optimization_event);
  /**
   * ⚠️ THREE KEYS, BECAUSE THIS RULE HAS NEVER ONCE FIRED IN PRODUCTION.
   *
   * It read `landing_page_url || product_url`. `detectCleanSegmentRollup`, forty lines
   * down in the same file, reads `landing_url || landing_page_url`. And the only caller
   * that builds an intent for either — buildCampaignIntent in computeBudgetRecommendation
   * — sets `landing_url` and nothing else. So `intentProductDomain` was always null,
   * `heuristicEnabled` was always false, and the whole different-business exclusion was
   * dead code the entire time it has shipped.
   *
   * Reading all three is the fix. It turns the rule on for the first time, which is
   * deliberate and narrow: it still only drops an ad set when the funnel AND the domain
   * both differ, and a campaign the owner linked to this product is now spared above.
   */
  const intentProductDomain = rootDomain(
    newCampaignIntent?.product?.landing_page_url
      || newCampaignIntent?.product?.product_url
      || newCampaignIntent?.product?.landing_url
      || null,
  );
  const heuristicEnabled = !forceUsePastData
    && intentEventType != null
    && intentProductDomain != null;

  const excluded = [];
  const filtered = [];

  const intentProductId = newCampaignIntent?.product?.id || null;

  for (const adset of pastAdSets) {
    if (!adset?.ad_set_id) continue;
    /**
     * ⚠️ THE OWNER'S TAG DECIDES BEFORE ANY THRESHOLD DOES — in BOTH directions, and
     * that is why it sits above the age cap and the spend floor.
     *
     * Tagged to a different product is a human saying this campaign sold something
     * else, which no amount of spend or recency can outrank. Tagged to THIS product is
     * the same human saying the opposite, so it must survive the heuristics below —
     * rule 3 in particular would otherwise drop an owner's own linked campaign for
     * pointing at a tracker domain.
     *
     * An ABSENT tag says nothing at all and changes nothing here: 93 of 94 imported
     * campaigns in production have none, so treating it as a negative would empty the
     * pool on essentially every account.
     */
    if (intentProductId && adset.tagged_product_id && adset.tagged_product_id !== intentProductId) {
      excluded.push({ ad_set_id: adset.ad_set_id, reason: "the owner linked this campaign to a different product" });
      continue;
    }
    const ownerLinked = Boolean(intentProductId) && adset.tagged_product_id === intentProductId;
    const recencyDays = recencyDaysFromAdset(adset);
    if (recencyDays > MAX_AGE_DAYS) {
      excluded.push({ ad_set_id: adset.ad_set_id, reason: "older than 365 days — stale data" });
      continue;
    }
    const spend = adset.performance?.spend_cents || 0;
    if (spend < MIN_SPEND_CENTS) {
      excluded.push({ ad_set_id: adset.ad_set_id, reason: `lifetime spend $${(spend / 100).toFixed(0)} below $50 floor — statistical noise` });
      continue;
    }
    // Domain-mismatch + wrong-event-type heuristic. Both signals together
    // indicate the ad set is for a different product on a different
    // domain with a different funnel — there's no portable signal:
    //   - cpm_ctr_cvr requires matching event_type (wrong here)
    //   - cpm_ctr_only requires matching product/audience (wrong here)
    // Either signal alone could still be portable (e.g., snowboard-domain
    // lead-gen ad set could donate CPM/CTR to a snowboard PURCHASE campaign),
    // so we only drop when BOTH fire.
    if (heuristicEnabled && !ownerLinked) {
      const adEventType = adset.performance?.event_type;
      const wrongEventType = adEventType != null && adEventType !== "none" && adEventType !== intentEventType;
      const adDomain = rootDomain(
        adset?.top_ad?.normalized_landing_url || adset?.top_ad?.landing_url,
      );
      const wrongDomain = adDomain != null && adDomain !== intentProductDomain;
      if (wrongEventType && wrongDomain) {
        excluded.push({
          ad_set_id: adset.ad_set_id,
          reason: `different funnel (event_type=${adEventType}, intent=${intentEventType}) AND different product domain (${adDomain} ≠ ${intentProductDomain}) — no portable signal`,
        });
        continue;
      }
    }
    // Note: learning-phase ad sets are NO LONGER pre-filtered. AI Call A
    // tags them as `cpm_ctr_only` (CPM + CTR portable from learning phase,
    // CVR is exploration noise). projectFromPartialMatches uses these for a
    // partial projection (user CPM × user CTR × industry CVR). This recovers
    // signal we previously discarded — especially important for new accounts
    // whose only data is a still-warming test.
    //
    // The clean-segment fast-path still requires learning_phase_exited
    // internally (it does a deterministic CPA rollup that exploration noise
    // would corrupt) — see detectCleanSegmentRollup.
    filtered.push(adset);
  }

  // Top-N by recency × spend. Recency decay weights recent campaigns
  // disproportionately so a 30d/$1k campaign outranks a 200d/$2k campaign.
  filtered.sort((a, b) => {
    const aScore = recencyWeight(recencyDaysFromAdset(a)) * (a.performance?.spend_cents || 0);
    const bScore = recencyWeight(recencyDaysFromAdset(b)) * (b.performance?.spend_cents || 0);
    return bScore - aScore;
  });

  if (filtered.length > TOP_N_TO_AI) {
    const dropped = filtered.slice(TOP_N_TO_AI);
    for (const adset of dropped) {
      excluded.push({ ad_set_id: adset.ad_set_id, reason: "low priority by recency × spend score (kept top 20)" });
    }
  }

  return { kept: filtered.slice(0, TOP_N_TO_AI), excluded };
}

// ── Cache key ─────────────────────────────────────────────────────────────

function intentDigest(intent) {
  // Only the dimensions that affect relevance matching live in the key.
  // Stated daily budget intentionally NOT included — it doesn't change which
  // past ad sets resemble the launch.
  const norm = {
    product_id: intent?.product?.id || intent?.product?.product_id || null,
    industry: intent?.product?.industry || null,
    audience_role: intent?.planned_audience_role || null,
    geo_countries: Array.isArray(intent?.planned_geo?.countries)
      ? [...intent.planned_geo.countries].sort()
      : [],
    geo_radius_miles: intent?.planned_geo?.radius_miles ?? null,
    optimization_event: intent?.planned_optimization_event || null,
  };
  return JSON.stringify(norm);
}

function adSetsDigest(adSets) {
  // Hash ids + their updated_times (when present, else dates_active.end).
  // Any structural change to past data produces a different digest →
  // different cache key → re-run.
  const entries = (adSets || [])
    .map((a) => `${a.ad_set_id}@${a?.dates_active?.end || a?.dates_active?.start || "0"}`)
    .sort();
  return entries.join("|");
}

export function computeRelevanceCacheKey({ pastAdSets, newCampaignIntent, forceUsePastData }) {
  const payload = JSON.stringify({
    adsets: adSetsDigest(pastAdSets),
    intent: intentDigest(newCampaignIntent),
    force: !!forceUsePastData,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

// ── AI invocation ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are matching past Meta ad sets to a new ad campaign launch.

Your job: decide which past ad sets resemble the new campaign and what role each plays in projecting performance.

Role taxonomy (assign one per matched ad set):
- cpm_ctr_cvr: full match — same product, same audience role, same funnel stage, AND learning phase exited. Use all three metrics for projection.
- cpm_ctr_only: CPM and CTR are portable but CVR is NOT. Two distinct cases trigger this role:
    (a) same audience role, DIFFERENT product → CVR is product-specific so don't trust it cross-product, but the user's auction price (CPM) and creative response (CTR) carry over.
    (b) same product/audience role but the ad set is still in learning phase (status not ACTIVE AND conversions < 50) → CVR is exploration noise (Meta serving to wrong-fit users while it hunts), but CPM and CTR are real signal even mid-learning.
- cpm_only: different audience role (e.g. retention vs cold). Only CPM is portable enough to use; CTR and CVR depend on audience-product fit.
- exclude_for_projection: don't use for projection at all (e.g. LP_VIEW optimization gives fake CVR; LEAD-gen funnel pulls click-prone audiences with inflated CTR; very different product line; or stopped early in learning phase with negligible spend).

Match quality (overall):
- strong: ≥1 cpm_ctr_cvr match exists for this exact product/audience/funnel.
- partial: matches exist but only at cpm_ctr_only or cpm_only role.
- weak: matches present but stretchy (different product, very different audience).
- none: nothing matches meaningfully — fall through to industry estimate.

Hard rules:
- THE OWNER'S OWN PRODUCT TAG OUTRANKS EVERY INFERENCE YOU CAN MAKE. Each past ad set carries \`tagged_product_id\`: the product a human linked its campaign to, or null. When it matches the new campaign's product id, that ad set IS for this product — do not demote it because its landing URL looks different (trackers, redirects and renamed pages all break URL comparison). When it is null, the tag says NOTHING: almost no imported campaign is tagged, so fall back to the landing URL and treat the result as an inference, never as a negative. Ad sets tagged to a DIFFERENT product have already been removed before you see them.
- USE \`campaign_objective\` — what the campaign ASKED Meta for — over \`performance.event_type\`, which is only whatever happened to convert. A Leads campaign that caught one stray purchase is still a Leads campaign: Meta bought it a different audience, so its cost per result cannot price a Sales plan. Objective differs from the new campaign's → cpm_ctr_only at most, regardless of what the event_type says.
- A retention/warm audience cannot project CVR for a cold campaign (and vice versa). Use cpm_only or exclude.
- Event-type strictness for SALES projection: the ONLY ad sets that can be cpm_ctr_cvr for a PURCHASE-funnel campaign are ones whose performance.event_type === "purchase". Each ad set's slim shape includes event_type (one of "purchase" | "lead" | "complete_registration" | "subscribe" | "none"). Apply this rule:
    * event_type === "purchase" + product/audience match → cpm_ctr_cvr (full funnel portable)
    * event_type === "lead" / "complete_registration" / "subscribe" → cpm_ctr_only at most (CPM and CTR are portable; the conversion rate is the WRONG conversion event for a SALES projection — don't trust it as CVR-to-purchase)
    * optimization_event === LINK_CLICK / LP_VIEW → exclude_for_projection (these pull click-prone or curiosity audiences with inflated upper-funnel metrics; their CPA is cost-per-click, not cost-per-purchase)
    * optimization_event === LEAD_GENERATION when projecting SALES → cpm_ctr_only at most (the user paid Meta to find lead-form fillers, not buyers — different audience signal)
- Past landing URL ≠ new landing URL but same product line → still match for cpm_ctr_only.
- Different product line entirely → cpm_only at most.
- NEVER tag a learning-phase ad set as cpm_ctr_cvr. Learning-phase CVR is exploration cost, not a real conversion rate. Tag as cpm_ctr_only when product/audience match, cpm_only when only audience matches, exclude_for_projection when neither.

Output: structured JSON matching the provided schema. Be concise in reasons (≤ 200 chars). Cite the actual signal (e.g., "matches landing URL; same audience role; opt PURCHASE both" or "in learning phase — CPM/CTR portable, CVR not"). NEVER invent ad_set_ids — return only IDs from the input.

If nothing matches: return match_quality "none", empty matched_ad_sets, populate excluded_ad_sets with reasons, total_matched_events 0.`;

function buildUserPrompt(filteredPastAdSets, newCampaignIntent) {
  return [
    "## New campaign intent",
    JSON.stringify(newCampaignIntent, null, 2),
    "",
    "## Past ad sets (pre-filtered, top 20 by recency × spend)",
    JSON.stringify(filteredPastAdSets, null, 2),
    "",
    "Decide which of these past ad sets resemble the new campaign launch and assign each a role per the taxonomy above. Return structured JSON.",
  ].join("\n");
}

// ── Main entry point ──────────────────────────────────────────────────────

/**
 * @typedef {Object} RelevanceMatchOutput
 * @property {"strong"|"partial"|"weak"|"none"} match_quality
 * @property {Array} matched_ad_sets
 * @property {Array} excluded_ad_sets
 * @property {number} total_matched_events
 * @property {string[]} caveats
 * @property {number} qualifying_events — sum of events from matches with weight ≥ 0.3 and role !== "exclude_for_projection"
 * @property {number|null} freshest_recency_days — min recency across qualifying matches (0 for currently-running, null when no matches)
 * @property {"strong"|"moderate"|"excluded"} tier — composite of qualifying_events × freshest_recency_days
 * @property {boolean} stat_power_passed — derived: tier !== "excluded". Kept for backward compat; prefer reading tier directly.
 * @property {string} cache_key
 * @property {"cache"|"ai"|"skipped"} source
 */

/**
 * @param {Object} args
 * @param {Array} args.pastAdSets - PastAdSet[] from loadPastMetaAdSets
 * @param {Object} args.newCampaignIntent - product + intent dimensions
 * @param {Object} [args.cache] - metadata.strategist_cache (read)
 * @param {Object} [args.cacheUpdates] - bag for persistCacheUpdates (write)
 * @param {boolean} [args.forceUsePastData=false] - bypass learning-phase filter; widen range
 * @returns {Promise<RelevanceMatchOutput>}
 */
/**
 * Detect a "clean segment" — ≥ N past ad sets that share product + audience
 * role + optimization event with the new campaign. When this fires we trust
 * the deterministic spend-weighted CPA rollup and skip the AI call entirely.
 *
 * Conservative match conditions (ALL required, all on the FILTERED pool):
 *   - The owner's own product tag matches, or the landing URL does
 *   - audience_definition.type matches the new campaign's planned_audience_role
 *     (cold ↔ broad, retention ↔ custom_audience, etc.)
 *   - optimization_event matches the new campaign's planned optimization
 *   - At least CLEAN_SEGMENT_MIN_ADSETS qualifying ad sets
 *
 * Returns the rollup payload (same shape as relevanceMatcher output) when
 * the segment is clean, or null when the case doesn't apply.
 */
export function detectCleanSegmentRollup(filteredAdSets, newCampaignIntent) {
  if (!Array.isArray(filteredAdSets) || filteredAdSets.length < CLEAN_SEGMENT_MIN_ADSETS) {
    return null;
  }
  const intentRole = newCampaignIntent?.planned_audience_role || null;
  const intentOpt = newCampaignIntent?.planned_optimization_event || null;
  const intentProductId = newCampaignIntent?.product?.id || null;
  // Use full normalized URL (host + path) for product matching instead of
  // hostname-only — multi-product Shopify stores were incorrectly matching
  // every product as "same product" under the old hostname comparison.
  const intentNormalizedUrl = normalizeUrl(
    newCampaignIntent?.product?.landing_url
    || newCampaignIntent?.product?.landing_page_url,
  )?.normalized || null;
  if (!intentRole || !intentOpt || (!intentProductId && !intentNormalizedUrl)) {
    return null;
  }

  const sameRole = (adset) => {
    const t = (adset?.audience_definition?.type || "").toLowerCase();
    if (intentRole === "cold") return t === "broad" || t === "interest_based" || t === "lookalike";
    if (intentRole === "retention") return t === "custom_audience" || t.includes("retention") || t.includes("customer_list");
    return false;
  };
  const sameOpt = (adset) => (adset?.optimization_event || "").toUpperCase() === intentOpt.toUpperCase();
  const sameProduct = (adset) => {
    /**
     * ⚠️ THE OWNER'S OWN TAG FIRST, AND UNTIL NOW THERE WAS NONE TO READ.
     *
     * This function's doc comment has always claimed it matches "landing URL host or
     * product_id", and `intentProductId` is computed above — but it was only ever used
     * to pass the gate at the top and was never compared to anything. There was no
     * product id on a PastAdSet to compare it WITH: the loader never joined the
     * campaigns table. So a chosen product with an id and no product_url passed the
     * gate, sameProduct returned falsy for every ad set, and this whole fast path
     * silently never fired.
     *
     * `tagged_product_id` now rides on every PastAdSet. A tag is a human's answer and
     * beats a URL comparison; an ABSENT tag means nothing (93 of 94 imported campaigns
     * have none) and falls through to the URL, which is where this has always been.
     */
    if (intentProductId && adset?.tagged_product_id) {
      return adset.tagged_product_id === intentProductId;
    }
    // Prefer pre-resolved normalized URL (set during context load with
    // redirect-following). Fall back to inline normalize for older cached
    // shapes that predate the field.
    const adsetNormalized = adset?.top_ad?.normalized_landing_url
      || normalizeUrl(adset?.top_ad?.landing_url)?.normalized
      || null;
    return intentNormalizedUrl && adsetNormalized && adsetNormalized === intentNormalizedUrl;
  };

  // Clean-segment fast-path does a deterministic spend-weighted CPA rollup,
  // so learning-phase ad sets (whose CPA is exploration cost, not optimized
  // delivery cost) MUST be excluded here even though the pre-filter no longer
  // drops them globally. Mixing learning-phase CPA into the rollup would
  // systematically over-estimate the recommended budget.
  //
  // Also gate on event_type matching the intended objective. For SALES
  // projections (PURCHASE optimization), only "purchase" event_type ad sets
  // count — a LEAD_GENERATION ad set's cost-per-event is cost-per-LEAD, not
  // cost-per-purchase. sameOpt already filters at the optimization-event level,
  // but event_type is the actual measured signal so we double-check here.
  const intentEventType = intentOpt === "PURCHASE" ? "purchase"
    : intentOpt === "LEAD" || intentOpt === "LEAD_GENERATION" ? "lead"
    : intentOpt === "COMPLETE_REGISTRATION" ? "complete_registration"
    : intentOpt === "SUBSCRIBE" ? "subscribe"
    : null;
  const matches = filteredAdSets.filter((a) =>
    a.performance?.learning_phase_exited === true
    && (intentEventType == null || a.performance?.event_type === intentEventType)
    && sameRole(a)
    && sameOpt(a)
    && sameProduct(a)
  );
  if (matches.length < CLEAN_SEGMENT_MIN_ADSETS) return null;

  // Spend-weighted CPA rollup (deterministic). Recency-decayed so recent
  // performance dominates — matches the rollupMetricsFromCampaigns logic.
  // Reads cost_per_event_cents; the event_type filter above guarantees these
  // costs are denominated in the intended event (purchase vs lead vs etc.).
  let weightedCpa = 0;
  let weightSum = 0;
  let totalEvents = 0;
  for (const adset of matches) {
    const cpa = adset?.performance?.cost_per_event_cents || 0;
    const spend = adset?.performance?.spend_cents || 0;
    const conversions = adset?.performance?.conversions || 0;
    if (cpa <= 0 || spend <= 0) continue;
    const recency = recencyWeight(recencyDaysFromAdset(adset));
    const w = spend * recency;
    weightedCpa += cpa * w;
    weightSum += w;
    totalEvents += conversions;
  }
  if (weightSum === 0) return null;
  const rollupCpa = Math.round(weightedCpa / weightSum);

  // Range from observed variance — p25 / p75 of the matched ad sets' CPAs.
  const sortedCpas = matches
    .map((a) => a?.performance?.cost_per_event_cents || 0)
    .filter((c) => c > 0)
    .sort((a, b) => a - b);
  const p25 = sortedCpas[Math.floor(sortedCpas.length * 0.25)] || rollupCpa;
  const p75 = sortedCpas[Math.floor(sortedCpas.length * 0.75)] || rollupCpa;

  // Clean-segment freshest recency drives tier — same logic as AI path.
  const freshestRecencyDays = Math.min(
    ...matches.map((a) => recencyDaysFromAdset(a)),
  );
  const tier = classifyTier({ qualifyingEvents: totalEvents, recencyDays: freshestRecencyDays });

  return {
    match_quality: "strong",
    matched_ad_sets: matches.map((a) => ({
      ad_set_id: a.ad_set_id,
      weight: 1.0,
      role: "cpm_ctr_cvr",
      reason: `Clean-segment match — same product, audience role (${intentRole}), and optimization event (${intentOpt}).`,
    })),
    excluded_ad_sets: [],
    total_matched_events: totalEvents,
    caveats: [
      `Skipped AI relevance matching — ${matches.length} past ad sets in this exact segment provided deterministic rollup.`,
    ],
    qualifying_events: totalEvents,
    freshest_recency_days: Number.isFinite(freshestRecencyDays) ? Math.round(freshestRecencyDays) : null,
    tier,
    stat_power_passed: tier !== "excluded",
    // Pre-computed rollup so the caller doesn't need to re-derive.
    rollup_cpa_cents: rollupCpa,
    rollup_range_cents: { low: p25, mid: rollupCpa, high: p75 },
    source_detail: "clean_segment_rollup",
  };
}

export async function relevanceMatcher({
  pastAdSets,
  newCampaignIntent,
  cache,
  cacheUpdates,
  forceUsePastData = false,
}) {
  // 1. Compute cache key + check
  const cacheKey = computeRelevanceCacheKey({ pastAdSets, newCampaignIntent, forceUsePastData });
  const cached = readHashedCache(cache, "meta_relevance", cacheKey, HASHED_CACHE_TTL.meta_relevance);
  if (cached) {
    console.log("\n[cpa-debug:relevanceMatcher] CACHE HIT");
    console.dir({
      cache_key: cacheKey.slice(0, 12),
      match_quality: cached.match_quality,
      matched_count: cached.matched_ad_sets?.length || 0,
      excluded_count: cached.excluded_ad_sets?.length || 0,
      qualifying_events: cached.qualifying_events,
      stat_power_passed: cached.stat_power_passed,
    }, { depth: null, colors: true });
    return { ...cached, cache_key: cacheKey, source: "cache" };
  }

  // 2. Pre-call filter. Pass the intent so the domain + event-type heuristic
  // can fire — drops ad sets whose data is unambiguously from a different
  // business + funnel, saving the AI call when everything is irrelevant.
  const { kept, excluded: prefilterExcluded } = preFilterAdSets(pastAdSets, forceUsePastData, newCampaignIntent);

  console.log("\n[cpa-debug:relevanceMatcher] CACHE MISS — pre-filtering past ad sets");
  console.dir({
    cache_key: cacheKey.slice(0, 12),
    force_use_past_data: forceUsePastData,
    input_ad_sets: pastAdSets?.length || 0,
    kept_after_filter: kept.length,
    excluded_by_filter: prefilterExcluded.length,
    intent: {
      product_id: newCampaignIntent?.product?.id,
      product_name: newCampaignIntent?.product?.name,
      industry: newCampaignIntent?.product?.industry,
      audience_role: newCampaignIntent?.planned_audience_role,
      geo_countries: newCampaignIntent?.planned_geo?.countries,
      opt_event: newCampaignIntent?.planned_optimization_event,
    },
  }, { depth: null, colors: true });

  // Fast-path: clean-segment rollup. When 5+ past ad sets share product +
  // audience role + optimization event with the new campaign, we trust the
  // deterministic spend-weighted rollup and skip Sonnet entirely. This is
  // the case Layer 1 (calibrated campaigns) used to handle — collapsed here
  // so all past-data signal flows through one path at the ad-set level.
  const cleanSegment = detectCleanSegmentRollup(kept, newCampaignIntent);
  if (cleanSegment) {
    console.log("[cpa-debug:relevanceMatcher] CLEAN-SEGMENT FAST-PATH — skipping AI");
    console.dir({
      matched_count: cleanSegment.matched_ad_sets.length,
      rollup_cpa_cents: cleanSegment.rollup_cpa_cents,
      qualifying_events: cleanSegment.qualifying_events,
    }, { depth: null, colors: true });
    if (cacheUpdates) cacheUpdates.meta_relevance = buildHashedCacheEntry(cacheKey, cleanSegment);
    return { ...cleanSegment, cache_key: cacheKey, source: "clean_segment" };
  }

  // Skip AI entirely when nothing remains. Save the call.
  if (kept.length === 0) {
    console.log("[cpa-debug:relevanceMatcher] SKIPPED AI — no qualifying past data");
    const output = {
      match_quality: "none",
      matched_ad_sets: [],
      excluded_ad_sets: prefilterExcluded,
      total_matched_events: 0,
      caveats: pastAdSets?.length
        ? [`All ${pastAdSets.length} past ad sets failed the pre-call filter (age cap, spend floor, or learning-phase gate).`]
        : ["No past Meta ad sets available."],
      qualifying_events: 0,
      freshest_recency_days: null,
      tier: "excluded",
      stat_power_passed: false,
    };
    if (cacheUpdates) cacheUpdates.meta_relevance = buildHashedCacheEntry(cacheKey, output);
    return { ...output, cache_key: cacheKey, source: "skipped" };
  }

  // 3. Invoke AI
  console.log("[cpa-debug:relevanceMatcher] INVOKING AI Call A — chat tier (Sonnet)");
  console.log("  → ad sets passed to AI:", kept.map((a) => `${a.ad_set_id} (${a.performance.spend_cents}¢ spend, ${a.performance.conversions} conversions)`).join(", "));
  let aiOutput;
  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: RelevanceMatchResultSchema,
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt(kept, newCampaignIntent),
      maxTokens: 2000,
    });
    aiOutput = object;
    console.log("[cpa-debug:relevanceMatcher] AI Call A returned");
    console.dir({
      match_quality: aiOutput.match_quality,
      matched: aiOutput.matched_ad_sets.map((m) => ({ id: m.ad_set_id.slice(-8), role: m.role, weight: m.weight, reason: m.reason })),
      excluded: aiOutput.excluded_ad_sets.map((e) => ({ id: e.ad_set_id.slice(-8), reason: e.reason })),
      total_matched_events: aiOutput.total_matched_events,
      caveats: aiOutput.caveats,
    }, { depth: null, colors: true });
  } catch (err) {
    console.warn("[cpa-debug:relevanceMatcher] AI Call A FAILED:", err.message);
    // Treat as no-match; caller falls through to AI Call B.
    const output = {
      match_quality: "none",
      matched_ad_sets: [],
      excluded_ad_sets: prefilterExcluded,
      total_matched_events: 0,
      caveats: [`Relevance matcher AI call failed: ${err.message}`],
      qualifying_events: 0,
      freshest_recency_days: null,
      tier: "excluded",
      stat_power_passed: false,
    };
    return { ...output, cache_key: cacheKey, source: "ai" }; // do NOT cache failures
  }

  // 4. Validate AI returned only IDs from the input pool
  const inputIds = new Set(kept.map((a) => a.ad_set_id));
  const validMatched = aiOutput.matched_ad_sets.filter((m) => inputIds.has(m.ad_set_id));
  const validExcluded = aiOutput.excluded_ad_sets.filter((e) => inputIds.has(e.ad_set_id));

  // Merge pre-filter exclusions with AI's exclusions (de-dupe by ad_set_id)
  const mergedExcludedMap = new Map();
  for (const e of prefilterExcluded) mergedExcludedMap.set(e.ad_set_id, e);
  for (const e of validExcluded) {
    // AI's reason wins when both exist — AI saw the data, pre-filter only saw thresholds
    mergedExcludedMap.set(e.ad_set_id, e);
  }
  const mergedExcluded = Array.from(mergedExcludedMap.values());

  // 5. Compute qualifying_events + freshest_recency (deterministic tier inputs)
  // qualifying_events: events from cpm_ctr_cvr matches with weight ≥ 0.3
  //   (these are the "trustworthy for full-funnel projection" matches)
  // freshest_recency: min recency across qualifying matches — if even one
  //   match is fresh, the pool reflects current auction conditions
  const matchedById = new Map(kept.map((a) => [a.ad_set_id, a]));
  let qualifyingEvents = 0;
  let freshestRecencyDays = Infinity;
  for (const match of validMatched) {
    if (match.weight < 0.3) continue;
    if (match.role === "exclude_for_projection") continue;
    const adset = matchedById.get(match.ad_set_id);
    if (!adset) continue;
    qualifyingEvents += adset.performance?.conversions || 0;
    const recency = recencyDaysFromAdset(adset);
    if (recency < freshestRecencyDays) freshestRecencyDays = recency;
  }
  const tier = classifyTier({ qualifyingEvents, recencyDays: freshestRecencyDays });
  // Backward-compat shim — readers can use `tier !== "excluded"` instead.
  const statPowerPassed = tier !== "excluded";

  console.log("[cpa-debug:relevanceMatcher] post-AI tier classification");
  console.dir({
    qualifying_events: qualifyingEvents,
    freshest_recency_days: freshestRecencyDays === Infinity ? null : Math.round(freshestRecencyDays),
    tier,
    decision: tier !== "excluded"
      ? `→ caller uses matches for projection (tier=${tier})`
      : "→ caller falls through to AI Call B (unless force_use_past_data)",
  }, { depth: null, colors: true });

  const output = {
    match_quality: aiOutput.match_quality,
    matched_ad_sets: validMatched,
    excluded_ad_sets: mergedExcluded,
    total_matched_events: aiOutput.total_matched_events,
    caveats: aiOutput.caveats || [],
    qualifying_events: qualifyingEvents,
    freshest_recency_days: freshestRecencyDays === Infinity ? null : Math.round(freshestRecencyDays),
    tier,
    stat_power_passed: statPowerPassed,
  };

  // 6. Cache (only successful AI runs, not failures)
  if (cacheUpdates) cacheUpdates.meta_relevance = buildHashedCacheEntry(cacheKey, output);

  return { ...output, cache_key: cacheKey, source: "ai" };
}

// Exported for unit tests of the pure helpers.
export const __test__ = { recencyWeight, recencyDaysFromAdset, intentDigest, adSetsDigest, buildUserPrompt, classifyTier };
