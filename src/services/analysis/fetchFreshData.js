/**
 * Fetch current campaign metrics from Meta API on demand.
 * Returns lifetime + last 7 days + campaign details + ad set summaries + daily trend.
 * Never throws — returns null on any error so chat isn't blocked.
 */

import { getInsightsWithBreakdowns, getDailyInsights, extractActionValue, ACTION_TYPES } from "@/services/meta/insights";
import { getCampaign } from "@/services/meta/campaigns";
import { getAdSets } from "@/services/meta/adsets";
import { getAdsByCampaign } from "@/services/meta/ads";

/**
 * @param {string} accessToken
 * @param {string} metaCampaignId
 * @param {object} [options]
 * @param {string} [options.window="maximum"] - Meta date_preset for the totals
 *   window. Applied to the campaign totals AND the ad set / ad fetches so the
 *   funnel and the per-entity breakdown always read the SAME window (no 7d-vs-
 *   lifetime mismatch). `lifetime` is always fetched separately for the benchmark
 *   baseline; the 14-day daily series is always fetched for the trend sparklines.
 */
export async function fetchFreshCampaignData(accessToken, metaCampaignId, options = {}) {
  const window = options.window || "maximum";
  const isAllTime = window === "maximum";
  try {
    const [lifetimeResult, weekResult, todayResult, currentResult, campaignDetail, adSetsResult, adsResult, dailyResult] = await Promise.all([
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: "maximum" }),
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: "last_7d" }),
      // Today so far (in-progress, partial day). Meta's last_7d/last_14d presets
      // exclude today, so we fetch it explicitly for the live pacing / acute-break read.
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: "today" }).catch(() => null),
      // Selected-window totals. When all-time, reuse the lifetime fetch (no extra call).
      isAllTime ? Promise.resolve(null) : getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: window }),
      getCampaign(accessToken, metaCampaignId, { datePreset: "maximum" }).catch(() => null),
      getAdSets(accessToken, metaCampaignId, { datePreset: window, includeInsights: true }).catch(() => null),
      getAdsByCampaign(accessToken, metaCampaignId, { datePreset: window, includeInsights: true }).catch(() => null),
      // Daily series follows the SELECTED window so the trend line + per-stage
      // sparklines reflect the same dates the numbers do (all-time on analyze →
      // full history). Days with no spend are filtered out downstream.
      getDailyInsights(accessToken, metaCampaignId, { datePreset: window }).catch(() => ({ data: [] })),
    ]);

    const lifetime = summarizeInsights(lifetimeResult?.data?.[0]);
    const lastActivityDate = lifetime?.dateStop || null;
    // The window the report diagnoses on. All-time → lifetime; otherwise the picked window.
    const current = isAllTime ? lifetime : summarizeInsights(currentResult?.data?.[0]);

    return {
      lifetime,
      last7Days: summarizeInsights(weekResult?.data?.[0]),
      today: summarizeInsights(todayResult?.data?.[0]),
      current,
      window,
      campaignDetail: campaignDetail ? summarizeCampaignDetail(campaignDetail, lifetime?.spend || 0) : null,
      adSetSummaries: adSetsResult?.length ? summarizeAdSets(adSetsResult) : null,
      adSummaries: adsResult?.length ? summarizeAds(adsResult) : null,
      dailyTrend: summarizeDailyTrend(dailyResult?.data || [], lastActivityDate),
    };
  } catch (err) {
    console.error("[fetchFreshCampaignData] Failed:", err.message);
    return null;
  }
}

/**
 * Pull the mid-funnel event counts Meta returns inside the `actions` array.
 * summarizeInsights otherwise drops these — the on-demand analyzer needs them
 * to compute the full acquisition funnel (impressions → clicks → LPV → ATC →
 * checkout → purchase) and localize the bottleneck.
 */
export function extractFunnel(actions) {
  const empty = {
    landing_page_views: 0, add_to_carts: 0, initiate_checkouts: 0, purchases: 0,
    leads: 0, engagement: 0, video_views: 0, installs: 0, messaging: 0,
  };
  if (!actions || !Array.isArray(actions)) return empty;
  const purchases =
    extractActionValue(actions, ACTION_TYPES.PURCHASE) ||
    extractActionValue(actions, ACTION_TYPES.OMNI_PURCHASE) ||
    0;
  return {
    landing_page_views: extractActionValue(actions, ACTION_TYPES.LANDING_PAGE_VIEW),
    add_to_carts: extractActionValue(actions, ACTION_TYPES.ADD_TO_CART),
    initiate_checkouts: extractActionValue(actions, ACTION_TYPES.INITIATE_CHECKOUT),
    purchases,
    // First non-zero wins (no double-count): the `lead` aggregate, else instant-form,
    // else website pixel leads.
    leads:
      extractActionValue(actions, ACTION_TYPES.LEAD) ||
      extractActionValue(actions, ACTION_TYPES.ONSITE_LEAD_GROUPED) ||
      extractActionValue(actions, ACTION_TYPES.OFFSITE_PIXEL_LEAD),
    // Non-ecom result events, so the analyzer can score leads/engagement/app
    // campaigns on the metric they actually optimize for.
    engagement:
      extractActionValue(actions, ACTION_TYPES.POST_ENGAGEMENT) ||
      extractActionValue(actions, ACTION_TYPES.PAGE_ENGAGEMENT),
    video_views: extractActionValue(actions, ACTION_TYPES.VIDEO_VIEW),
    installs:
      extractActionValue(actions, ACTION_TYPES.APP_INSTALL) ||
      extractActionValue(actions, ACTION_TYPES.MOBILE_APP_INSTALL),
    messaging: extractActionValue(actions, ACTION_TYPES.MESSAGING_FIRST_REPLY),
  };
}

function summarizeInsights(row) {
  if (!row) return null;
  const actions = row.actions || row.raw?.actions || [];
  const conversions =
    extractActionValue(actions, ACTION_TYPES.PURCHASE) ||
    extractActionValue(actions, ACTION_TYPES.OMNI_PURCHASE) ||
    extractActionValue(actions, ACTION_TYPES.LEAD) ||
    extractActionValue(actions, ACTION_TYPES.ONSITE_LEAD_GROUPED) ||
    extractActionValue(actions, ACTION_TYPES.OFFSITE_PIXEL_LEAD) ||
    extractActionValue(actions, ACTION_TYPES.COMPLETE_REGISTRATION) ||
    0;
  const roasArr = row.purchaseRoas || row.raw?.purchase_roas || [];
  const roas = roasArr[0]?.value ? parseFloat(roasArr[0].value) : null;
  const actionValues = row.actionValues || row.raw?.action_values || [];
  const purchaseValue = Array.isArray(actionValues)
    ? actionValues.find((a) => a.action_type === "purchase" || a.action_type === "omni_purchase")
    : null;

  return {
    dateStart: row.dateStart || null,
    dateStop: row.dateStop || null,
    spend: row.spend || 0,
    impressions: row.impressions || 0,
    reach: row.reach || 0,
    clicks: row.clicks || 0,
    // Link clicks (clicks to the destination), NOT all clicks. The funnel's
    // clicks → landing-page-view step must divide by these: landing page views only
    // fire from link clicks, so dividing by ALL clicks (which include reactions,
    // comments, expands, page likes) systematically understates the rate and falsely
    // flags the landing page as the leak. Falls back to all clicks when Meta omits it.
    linkClicks: row.inlineLinkClicks || (row.raw?.inline_link_clicks ? parseInt(row.raw.inline_link_clicks, 10) : 0),
    conversions,
    conversionValue: purchaseValue ? parseFloat(purchaseValue.value) || 0 : 0,
    roas,
    ctr: row.ctr || 0,
    cpc: row.cpc || 0,
    cpm: row.cpm || 0,
    frequency: row.frequency || 0,
    // Full acquisition funnel — impressions/clicks are above; these are the
    // mid-funnel stages Meta reports inside `actions`.
    funnel: extractFunnel(actions),
  };
}

// ── Optimization config (what Meta is bidding for) ───────────────────
// The optimization event is the IDENTITY of the "result" Meta counts: a Sales
// campaign optimizing for Purchase vs Add to Cart is a different (and often wrong)
// setup even when the result numbers look identical. Read straight off the entity's
// own promoted_object / optimization_goal — the campaign's actual config, never
// Blot's stored pixel selection — so it's correct even for campaigns built outside Blot.

// PURCHASE → "Purchase". (optimization_goal already has a display map in the transform.)
function humanizeCode(code) {
  if (!code) return null;
  return String(code)
    .toLowerCase()
    .split("_")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

// attribution_spec: [{ event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 }]
function formatAttributionWindow(spec) {
  if (!Array.isArray(spec) || !spec.length) return null;
  return spec
    .map((e) => {
      const kind = e.event_type === "CLICK_THROUGH" ? "click" : e.event_type === "VIEW_THROUGH" ? "view" : humanizeCode(e.event_type);
      return `${e.window_days}-day ${kind}`;
    })
    .join(", ");
}

// Works on a transformed ad set (full) or campaign (event only, for Advantage+).
function summarizeOptimization(entity) {
  if (!entity) return null;
  const po = entity.promotedObject || null;
  const event = po?.custom_event_type
    ? humanizeCode(po.custom_event_type)
    : po?.custom_conversion_id
      ? "Custom conversion"
      : null;
  const goal = entity.optimizationGoalDisplay || humanizeCode(entity.optimizationGoal) || null;
  if (!goal && !event) return null;
  return {
    goal, // what Meta bids to get (Conversions / Value / Link clicks / Landing page views ...)
    conversion_event: event, // the identity of the "result"; null for non-conversion goals
    destination: entity.destinationType ? humanizeCode(entity.destinationType) : null,
    attribution_window: formatAttributionWindow(entity.attributionSpec),
    has_pixel: !!po?.pixel_id,
  };
}

function summarizeCampaignDetail(campaign, lifetimeSpend) {
  const startTime = campaign.startTime;
  const dailyBudget = campaign.dailyBudget;

  // Activity ratio: how many days did the campaign actually spend vs how long it existed
  let activityRatio = null;
  if (startTime && dailyBudget > 0 && lifetimeSpend > 0) {
    const campaignAgeDays = Math.max(1, Math.floor((Date.now() - new Date(startTime).getTime()) / 86400000));
    const estimatedDaysActive = Math.round(lifetimeSpend / dailyBudget);
    activityRatio = { campaignAgeDays, estimatedDaysActive, pct: Math.round((estimatedDaysActive / campaignAgeDays) * 100) };
  }

  return {
    effectiveStatus: campaign.effectiveStatus,
    objective: campaign.objective,
    dailyBudget,
    lifetimeBudget: campaign.lifetimeBudget,
    budgetRemaining: campaign.budgetRemaining,
    bidStrategy: campaign.bidStrategy,
    // Campaign-level optimization (Advantage+ Shopping carries the event here; for
    // standard campaigns the event lives on each ad set instead).
    optimization: summarizeOptimization(campaign),
    startTime,
    endTime: campaign.endTime || campaign.stopTime,
    hasIssues: campaign.hasIssues,
    issuesInfo: campaign.issuesInfo?.map(i => i.error_summary || i.error_message).filter(Boolean) || [],
    activityRatio,
  };
}

function summarizeAdSets(adSets) {
  return adSets.slice(0, 10).map(as => ({
    id: as.id || as.adset_id || null,
    name: as.name,
    effectiveStatus: as.effectiveStatus,
    isLearning: as.isLearning,
    learningStatus: as.learningStatus,
    dailyBudget: as.dailyBudget,
    lifetimeBudget: as.lifetimeBudget,
    targeting: summarizeTargeting(as.targeting),
    // What this ad set optimizes for (the event = the identity of its "result").
    optimization: summarizeOptimization(as),
    spend: as.insights?.spend || 0,
    impressions: as.insights?.impressions || 0,
    clicks: as.insights?.clicks || 0,
    conversions: as.insights?.conversions || 0,
    costPerResult: as.insights?.costPerResult || 0,
    ctr: as.insights?.ctr || 0,
    roas: as.insights?.purchaseRoas || 0,
  }));
}

function summarizeAds(ads) {
  return ads.slice(0, 15).map(ad => {
    const c = ad.creative || {};
    // Determine creative format. Carousel ONLY for true swipeable carousels
    // (link_data.child_attachments with multiple cards). An Advantage+ / flexible
    // creative also carries an asset_feed_spec with multiple image assets, but those
    // are rotated variants of a single-image ad, NOT a carousel — call it an Image.
    const childAttachments = c.objectStorySpec?.link_data?.child_attachments?.length || 0;
    const hasImage = !!(c.imageUrl || c.assetFeedSpec?.images?.length);
    const format = c.videoId ? "Video" : childAttachments > 1 ? "Carousel" : hasImage ? "Image" : "Link";
    return {
      id: ad.id || ad.ad_id || null,
      creativeId: ad.creativeId || ad.creative?.id || null,
      accountId: ad.accountId || ad.account_id || null,
      name: ad.name,
      adsetName: ad.adsetName || null,
      effectiveStatus: ad.effectiveStatus,
      format,
      headline: c.headline || c.title || null,
      body: c.body ? (c.body.length > 80 ? c.body.slice(0, 80) + "..." : c.body) : null,
      cta: c.callToActionDisplay || c.callToAction || null,
      imageUrl: c.imageUrl || c.thumbnailUrl || null,
      spend: ad.insights?.spend || 0,
      impressions: ad.insights?.impressions || 0,
      clicks: ad.insights?.clicks || 0,
      ctr: ad.insights?.ctr || 0,
      conversions: ad.insights?.conversions || 0,
      costPerResult: ad.insights?.costPerResult || 0,
      qualityRanking: ad.qualityRankings?.interpretation?.quality || null,
      engagementRanking: ad.qualityRankings?.interpretation?.engagementRate || null,
    };
  });
}

function summarizeTargeting(t) {
  if (!t) return null;
  const parts = [];
  if (t.ageMin || t.ageMax) parts.push(`${t.ageMin || 18}-${t.ageMax || 65}`);
  const genderMap = { 1: "M", 2: "F" };
  if (t.genders?.length) parts.push(t.genders.map(g => genderMap[g] || "All").join("/"));
  const locs = t.locations?.slice(0, 3).map(l => l.value || l.name || l.key).filter(Boolean);
  if (locs?.length) parts.push(locs.join(", "));
  return parts.join(" | ") || null;
}

function summarizeDailyTrend(dailyRows, lastActivityDate = null) {
  const sorted = [...dailyRows].sort((a, b) => (a.dateStart || "").localeCompare(b.dateStart || ""));

  const lastDayWithSpend = sorted.length
    ? [...sorted].reverse().find(d => d.spend > 0)
    : null;

  // Days since last spend — use daily data if available, fall back to lifetime dateStop
  const today = new Date();
  const lastSpendDate = lastDayWithSpend?.dateStop
    ? new Date(lastDayWithSpend.dateStop)
    : lastActivityDate
      ? new Date(lastActivityDate)
      : null;
  const daysDormant = lastSpendDate ? Math.floor((today - lastSpendDate) / 86400000) : null;

  // If no daily rows at all, still return the dormancy signal from lifetime data
  if (!sorted.length) {
    return daysDormant != null ? { periodDays: 0, daysWithSpend: 0, daysDormant, lastSpendDate: lastActivityDate } : null;
  }

  // Trend: compare last 3 days avg vs prior 4 days avg
  const recent3 = sorted.slice(-3);
  const prior4 = sorted.slice(-7, -3);
  const avgSpend = (rows) => rows.length ? rows.reduce((s, r) => s + (r.spend || 0), 0) / rows.length : 0;
  const recentAvgSpend = avgSpend(recent3);
  const priorAvgSpend = avgSpend(prior4);
  const spendTrend = priorAvgSpend > 0
    ? Math.round(((recentAvgSpend - priorAvgSpend) / priorAvgSpend) * 100)
    : null;

  // Frequency trend (creative fatigue signal)
  const avgFreq = (rows) => {
    const valid = rows.filter(r => r.frequency > 0);
    return valid.length ? valid.reduce((s, r) => s + r.frequency, 0) / valid.length : 0;
  };

  const daysWithSpend = sorted.filter(r => r.spend > 0).length;

  // Per-day conversions and ROAS — enables declining detection with real data
  const dailyConversions = sorted.map(row => {
    const actions = row.actions || row.raw?.actions || [];
    return extractActionValue(actions, ACTION_TYPES.PURCHASE)
      || extractActionValue(actions, ACTION_TYPES.OMNI_PURCHASE)
      || extractActionValue(actions, ACTION_TYPES.LEAD)
      || 0;
  });

  const dailyConversionValue = sorted.map(row => {
    const actionValues = row.actionValues || row.raw?.action_values || [];
    if (!Array.isArray(actionValues)) return 0;
    const pv = actionValues.find(a => a.action_type === "purchase" || a.action_type === "omni_purchase");
    return pv ? parseFloat(pv.value) || 0 : 0;
  });

  const dailyRoas = sorted.map((row, i) => {
    const spend = row.spend || 0;
    if (spend <= 0) return null;
    const roasArr = row.purchaseRoas || row.raw?.purchase_roas || [];
    if (roasArr[0]?.value) return parseFloat(roasArr[0].value);
    // Fall back to computing from conversion value / spend
    return dailyConversionValue[i] > 0 ? dailyConversionValue[i] / spend : null;
  });

  // ROAS trend: recent 3-day avg vs prior 4-day avg (same pattern as spend trend)
  const avgRoas = (indices) => {
    const valid = indices.map(i => dailyRoas[i]).filter(r => r != null && r > 0);
    return valid.length ? valid.reduce((s, r) => s + r, 0) / valid.length : null;
  };
  const recentRoasIndices = sorted.slice(-3).map((_, i) => sorted.length - 3 + i);
  const priorRoasIndices = sorted.slice(-7, -3).map((_, i) => Math.max(0, sorted.length - 7) + i);
  const recentAvgRoas = avgRoas(recentRoasIndices);
  const priorAvgRoas = avgRoas(priorRoasIndices);
  const roasTrend = (priorAvgRoas != null && priorAvgRoas > 0 && recentAvgRoas != null)
    ? Math.round(((recentAvgRoas - priorAvgRoas) / priorAvgRoas) * 100)
    : null;

  // Per-day rows the analyzer needs to build the funnel-rate sparklines and the
  // result-metric trend line. spend stays in cents; funnel carries the per-day
  // mid-funnel event counts.
  const daily = sorted.map((row, i) => ({
    date: row.dateStart || row.dateStop || null,
    impressions: row.impressions || 0,
    clicks: row.clicks || 0,
    // Link clicks per day, so the funnel sparklines + the CTR trend use the same
    // link-click basis as the snapshot. Falls back to all clicks when Meta omits it.
    linkClicks: row.inlineLinkClicks || (row.raw?.inline_link_clicks ? parseInt(row.raw.inline_link_clicks, 10) : 0),
    reach: row.reach || 0,
    frequency: row.frequency || 0, // impressions / reach for the day (per-day fatigue read)
    spend: row.spend || 0, // cents
    value: dailyConversionValue[i] || 0, // dollars
    funnel: extractFunnel(row.actions || row.raw?.actions || []),
  }));

  return {
    periodDays: sorted.length,
    daysWithSpend,
    daysDormant,
    spendTrendPct: spendTrend,
    recentAvgDailySpend: Math.round(recentAvgSpend),
    frequencyRecent: parseFloat(avgFreq(recent3).toFixed(2)),
    frequencyPrior: parseFloat(avgFreq(prior4).toFixed(2)),
    lastSpendDate: lastDayWithSpend?.dateStop || lastActivityDate || null,
    // Per-day metrics for lifecycle detection
    dailyConversions,
    dailyRoas: dailyRoas.filter(r => r != null),
    roasTrend,
    daily,
  };
}
