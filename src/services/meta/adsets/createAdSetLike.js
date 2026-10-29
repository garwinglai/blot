import { createMetaClient } from "@/services/integrations/meta";
import { getAdSet } from "./read";
import { createAdSet } from "./write";

// Meta takes an attribution window only on a conversion goal (createAdSet's caller gates it).
const CONVERSION_GOALS = new Set(["OFFSITE_CONVERSIONS", "VALUE"]);

/**
 * The settings a new ad set copies from one already running in the same campaign: who it
 * reaches, what it optimizes for, how results are counted, and how it bids. Pure, so the copy
 * can be checked without Meta.
 *
 * Who it reaches is Blot's call, made in the analysis: the source's audience as is, or with the
 * age range it chose (ageMin/ageMax). Nothing here decides the audience.
 *
 * ⚠️ THE BUDGET FOLLOWS THE CAMPAIGN, NOT THE SOURCE. When the campaign holds the budget, an ad
 * set with its own budget or bid is rejected, so neither is sent. When budgets sit on the ad
 * sets, Meta rejects one without a budget ("Missing Daily Budget"), so the owner's approved
 * daily budget is required and the source's own budget is never reused.
 *
 * The end date carries over only while it is still ahead, so a test never ends before it starts.
 */
export function adSetLikeParams(source, { name, campaignHoldsBudget, dailyBudgetCents, ageMin = null, ageMax = null, now = Date.now() }) {
  if (!campaignHoldsBudget && !dailyBudgetCents) {
    throw new Error("This campaign sets a budget on each ad set, so the new ad set needs a daily budget.");
  }
  const endsLater = source.endTime && Date.parse(source.endTime) > now;
  const countsConversions = CONVERSION_GOALS.has(source.optimizationGoal) && !source.isIncrementalAttribution;
  return {
    name,
    campaignId: source.campaignId,
    targeting: withAges(source.targeting?.raw, ageMin, ageMax),
    status: "PAUSED",
    optimizationGoal: source.optimizationGoal,
    billingEvent: source.billingEvent,
    promotedObject: source.promotedObject || undefined,
    destinationType: source.destinationType || undefined,
    ...(countsConversions && source.attributionSpec ? { attributionSpec: source.attributionSpec } : {}),
    ...(source.isIncrementalAttribution ? { isIncrementalAttribution: true } : {}),
    ...(endsLater ? { endTime: source.endTime } : {}),
    ...(campaignHoldsBudget
      ? { bidStrategy: null }
      : { dailyBudget: dailyBudgetCents, bidStrategy: source.bidStrategy || undefined, bidAmount: source.bidAmount ?? undefined }),
  };
}

/**
 * The copied targeting with the age range Blot (or the owner) decided. Untouched when neither
 * age changes, so "same audience" is exactly the source's.
 *
 * ⚠️ ADVANTAGE+ AUDIENCE HOLDS ONLY A MINIMUM, CAPPED AT 25. The maximum is a suggestion it
 * delivers past, so it is not sent there, the same rule launch follows (push.js).
 */
export function withAges(targeting, ageMin, ageMax) {
  if (!targeting || (!ageMin && !ageMax)) return targeting;
  const advantageOn = targeting.targeting_automation?.advantage_audience === 1;
  const out = { ...targeting };
  if (ageMin) out.age_min = advantageOn ? Math.min(25, ageMin) : ageMin;
  if (ageMax && !advantageOn) out.age_max = ageMax;
  return out;
}

/**
 * Create a PAUSED ad set in a live campaign, set up like `sourceAdSetId`. The caller adds the
 * first ad and switches it on, so an ad set never runs empty.
 * @returns {Promise<{ id: string, campaignHoldsBudget: boolean }>}
 */
export async function createAdSetLike(accessToken, adAccountId, { sourceAdSetId, name, dailyBudgetCents = null, ageMin = null, ageMax = null }) {
  const source = await getAdSet(accessToken, sourceAdSetId);
  const campaign = await createMetaClient(accessToken).request(`/${source.campaignId}`, {
    params: { fields: "daily_budget,lifetime_budget" },
  });
  const campaignHoldsBudget = !!(campaign.daily_budget || campaign.lifetime_budget);
  const params = adSetLikeParams(source, { name, campaignHoldsBudget, dailyBudgetCents, ageMin, ageMax });
  const { id } = await createAdSet(accessToken, adAccountId, params);
  return { id, campaignHoldsBudget };
}
