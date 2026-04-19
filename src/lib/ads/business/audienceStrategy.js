/**
 * Audience strategy — determines ad set structure from available audience signals.
 *
 * Default: 1 broad (cold) ad set. Splits only when BOTH the audience signal
 * AND the budget clearly support it. Most small-budget advertisers are better
 * off consolidating into one ad set so Meta can exit learning faster.
 *
 * Three audience types:
 *   - cold: Broad targeting, let Meta find customers (always present)
 *   - lookalike: Based on customer list match (500+ matches = useful)
 *   - retargeting: Website visitors via pixel (1000+ in Website Custom Audience)
 *
 * @see Meta: Lookalike audiences need 1,000-50,000 source users for best results
 * @see Meta: Custom Audience minimum for lookalike is 100 matched users
 * @see Meta: Retargeting works best with 1,000+ website visitors in the audience pool
 */

/** Lookalike viability thresholds based on Meta match count */
const LOOKALIKE_SKIP = 100;
const LOOKALIKE_MARGINAL = 500;
const LOOKALIKE_STRONG = 10000;

/** Minimum Website Custom Audience size for retargeting */
const RETARGETING_MIN_POOL = 1000;

/** Retargeting budget allocation range */
const RETARGETING_BUDGET_MIN_PCT = 15;
const RETARGETING_BUDGET_MAX_PCT = 25;

/**
 * Assess lookalike viability from Meta custom audience match count.
 * @param {number|null} matchCount - Approximate matched users from Meta
 * @returns {{ viable: boolean, tier: "skip"|"marginal"|"useful", matchCount: number|null }}
 */
export function assessLookalikeViability(matchCount) {
  if (matchCount == null || matchCount < LOOKALIKE_SKIP) {
    return { viable: false, tier: "skip", matchCount };
  }
  if (matchCount < LOOKALIKE_MARGINAL) {
    return { viable: true, tier: "marginal", matchCount };
  }
  if (matchCount >= LOOKALIKE_STRONG) {
    return { viable: true, tier: "strong", matchCount };
  }
  return { viable: true, tier: "useful", matchCount };
}

/**
 * Assess retargeting viability from Website Custom Audience approximate_count.
 * This is the real pool size (actual website visitors tracked by pixel),
 * not ad-attributed events.
 * @param {number|null} poolSize - approximate_count from WCA
 * @returns {{ eligible: boolean, poolSize: number, budgetPct: number }}
 */
export function assessRetargetingViability(poolSize) {
  if (poolSize == null || poolSize < 0 || poolSize < RETARGETING_MIN_POOL) {
    return { eligible: false, poolSize: poolSize || 0, budgetPct: 0 };
  }
  // Linear interpolation: 1000 visitors = 15%, 5000+ = 25%
  const t = Math.min((poolSize - 1000) / 4000, 1);
  const budgetPct = Math.round(RETARGETING_BUDGET_MIN_PCT + t * (RETARGETING_BUDGET_MAX_PCT - RETARGETING_BUDGET_MIN_PCT));
  return { eligible: true, poolSize, budgetPct };
}

/**
 * Determine if existing-customer exclusion should be applied.
 * Automatic when customer list or verified pixel exists.
 * @param {Object} params
 * @param {boolean} params.hasCustomerList - Customer list uploaded
 * @param {boolean} params.hasVerifiedPixel - Pixel resolved and active
 * @returns {boolean}
 */
export function shouldExcludeExistingCustomers({ hasCustomerList, hasVerifiedPixel }) {
  return hasCustomerList || hasVerifiedPixel;
}

/**
 * Build audience config for campaign structure.
 * Called from prefillPlanFields with available audience signals.
 *
 * @param {Object} params
 * @param {Object|null} params.customerList - { audienceId, matchCount } from intake
 * @param {Object} params.geo - { country: "US", states: [] }
 * @param {boolean} params.hasPixel - Active pixel exists
 * @param {Object|null} params.retargetingPool - { audienceId, approximateCount } from WCA check
 * @param {Object|null} params.resolvedPixel - { id, name } from pixel resolution
 * @param {Array<{audience_type: string, avg_cpa_cents: number, campaigns: number}>} [params.audiencePriorities]
 *   Phase 4C — ranked list of prior winning audience types from applyProductLearnings.
 *   When present, the primary audience preference is tagged so downstream structure
 *   builders can weight budget splits toward the historical winner. No-op when empty.
 * @returns {Object} audienceConfig for buildCampaignStructure
 */
export function buildAudienceConfig({ customerList, geo, hasPixel, retargetingPool, resolvedPixel, audiencePriorities }) {
  const lookalike = customerList?.matchCount
    ? assessLookalikeViability(customerList.matchCount)
    : { viable: false, tier: "skip", matchCount: null };

  const retargeting = retargetingPool?.approximateCount != null
    ? assessRetargetingViability(retargetingPool.approximateCount)
    : { eligible: false, poolSize: 0, budgetPct: 0 };

  const hasVerifiedPixel = !!resolvedPixel?.id;
  const excludeExisting = shouldExcludeExistingCustomers({
    hasCustomerList: !!customerList?.audienceId,
    hasVerifiedPixel,
  });

  // Phase 4C: surface the historical preferred audience so downstream
  // consumers (buildMultiCampaignStructure / UI copy) can honor it.
  const preferredAudienceType = Array.isArray(audiencePriorities) && audiencePriorities.length > 0
    ? audiencePriorities[0].audience_type
    : null;

  return {
    geo: geo || { country: "US", states: [] },
    lookalike,
    retargeting: {
      ...retargeting,
      audienceId: retargetingPool?.audienceId || null,
    },
    hasPixel: hasPixel || false,
    resolvedPixel: resolvedPixel || null,
    excludeExistingCustomers: excludeExisting,
    customerListAudienceId: customerList?.audienceId || null,
    preferredAudienceType,
    audiencePriorities: audiencePriorities || [],
  };
}
