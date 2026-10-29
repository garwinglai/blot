/**
 * Fetch current campaign metrics from Meta API on demand.
 * Returns lifetime + last 7 days + campaign details + ad set summaries + daily trend.
 * Never throws — returns null on any error so chat isn't blocked.
 */

import { getInsightsWithBreakdowns, getInsightsByAsset, getDailyInsights, extractActionValue, ACTION_TYPES, CLICK_ONLY_WINDOW } from "@/services/meta/insights";
import { readWordingResults } from "@/lib/ads/creative/wordingResults";
import { getCampaign, getAdAccountSpendingStatus } from "@/services/meta/campaigns";
import { getAdSets } from "@/services/meta/adsets";
import { getAdsByCampaign } from "@/services/meta/ads";
import { standardEventCounts } from "./metaResultEvents";
import { attachIdleAdHistory } from "./idleAdHistory";

/**
 * REPLAY ONLY. Meta reports statuses as they are TODAY, so a campaign that ended last
 * month reads "PAUSED" on every replayed morning and the analyzer would write a
 * wrap-up instead of a live read. This restores what was true that morning, as far as
 * the numbers can tell:
 *   - the campaign, an ad set or an ad that spent in the two days before the morning
 *     was running, so it reads ACTIVE;
 *   - an ad created after that morning did not exist yet, so it is dropped;
 *   - the account-level status (spend cap, funds) is today's only, so it is cleared.
 * Anything else keeps today's status. Learning status cannot be reconstructed and is
 * left as Meta reports it now (a known limit of the replay).
 */
function asOfState(out, asOf) {
  const morning = new Date(`${asOf}T00:00:00Z`).getTime();
  const recentDays = new Set([1, 2].map((n) => new Date(morning - n * 86400000).toISOString().slice(0, 10)));
  // The raw daily rows arrive camelCased by the insights client (dateStart, adId, adsetId).
  const spentRecently = (rows, idKey) => {
    const ids = new Set();
    for (const r of rows || []) if (recentDays.has(r.dateStart) && Number(r.spend) > 0) ids.add(r[idKey]);
    return ids;
  };
  const liveAdSets = spentRecently(out.adSetDailyRaw, "adsetId");
  const liveAds = spentRecently(out.adDailyRaw, "adId");
  const activate = (x) => ({ ...x, effectiveStatus: "ACTIVE", ...(x.status ? { status: "ACTIVE" } : {}) });

  if (out.campaignDetail && (out.last7Days?.impressions || 0) > 0) out.campaignDetail = activate(out.campaignDetail);
  // ⚠️ The account check (spend cap, funds, disabled) is TODAY's, and Meta cannot say what it
  // was on a past morning. Left in, an account capped today read as "the whole account stopped
  // spending" on every replayed morning (first eval run, 2026-10-05). Unknown is the truth.
  out.accountStatus = null;
  if (out.adSetSummaries) out.adSetSummaries = out.adSetSummaries.map((a) => (liveAdSets.has(a.id) ? activate(a) : a));
  if (out.adSummaries) {
    out.adSummaries = out.adSummaries
      .filter((a) => !a.createdTime || new Date(a.createdTime).getTime() < morning)
      .map((a) => (liveAds.has(a.id) ? activate(a) : a));
  }
  return out;
}

/**
 * A Meta date preset as a FIXED range, for reading a campaign as it stood on the morning
 * of `asOf` (replay only). Every window ends the day BEFORE `asOf`, because at a morning
 * read today has no data yet: "last_7d" on the morning of the 10th is the 3rd to the 9th,
 * exactly what Meta's own preset means when read that morning.
 *
 * "maximum" starts 1,000 days back, inside Meta's 37-month limit, which is far longer
 * than any campaign this replays.
 *
 * @param {string} preset  a Meta date_preset: "maximum", "yesterday" or "last_<N>d"
 * @param {string} asOf    "YYYY-MM-DD"
 * @returns {{ since: string, until: string }}
 */
export function replayRange(preset, asOf) {
  const base = new Date(`${asOf}T00:00:00Z`);
  const daysBack = (n) => new Date(base.getTime() - n * 86400000).toISOString().slice(0, 10);
  if (preset === "maximum") return { since: daysBack(1000), until: daysBack(1) };
  if (preset === "yesterday") return { since: daysBack(1), until: daysBack(1) };
  const m = /^last_(\d+)d$/.exec(preset || "");
  if (m) return { since: daysBack(Number(m[1])), until: daysBack(1) };
  throw new Error(`replayRange: no fixed range for preset "${preset}"`);
}

/**
 * @param {string} accessToken
 * @param {string} metaCampaignId
 * @param {object} [options]
 * @param {string} [options.window="maximum"] - Meta date_preset for the totals
 *   window. Applied to the campaign totals AND the ad set / ad fetches so the
 *   funnel and the per-entity breakdown always read the SAME window (no 7d-vs-
 *   lifetime mismatch). `lifetime` is always fetched separately for the benchmark
 *   baseline; the 14-day daily series is always fetched for the trend sparklines.
 * @param {string} [options.asOf] - REPLAY ONLY ("YYYY-MM-DD"). Read the campaign as it
 *   stood on the MORNING of that day: every relative window becomes a fixed date range
 *   ending the day before, and "today so far" is empty. Used by the agent eval to replay
 *   real history. Unset in production, where every window is relative to now.
 */
export async function fetchFreshCampaignData(accessToken, metaCampaignId, options = {}) {
  const window = options.window || "maximum";
  const isAllTime = window === "maximum";
  // A window as Meta should see it: the preset itself live, a fixed range on replay.
  const at = (preset) => (options.asOf ? { timeRange: replayRange(preset, options.asOf) } : { datePreset: preset });
  try {
    const [lifetimeResult, weekResult, todayResult, currentResult, campaignDetail, adSetsResult, adsResult, dailyResult, adDailyResult, adSetDailyResult, bodyAssetResult, titleAssetResult] = await Promise.all([
      getInsightsWithBreakdowns(accessToken, metaCampaignId, at("maximum")),
      getInsightsWithBreakdowns(accessToken, metaCampaignId, at("last_7d")),
      // Today so far (in-progress, partial day). Meta's last_7d/last_14d presets
      // exclude today, so we fetch it explicitly for the live pacing / acute-break read.
      // On replay the read happens in the morning, before the day has any data.
      options.asOf ? Promise.resolve(null) : getInsightsWithBreakdowns(accessToken, metaCampaignId, { datePreset: "today" }).catch(() => null),
      // Selected-window totals. When all-time, reuse the lifetime fetch (no extra call).
      isAllTime ? Promise.resolve(null) : getInsightsWithBreakdowns(accessToken, metaCampaignId, at(window)),
      // ⚠️ SAY SO WHEN THIS FAILS. summarizeCampaignDetail reads NODE fields only
      // (objective, status, budgets, bid strategy, promoted object, issues) — the
      // insights half is discarded here, and `lifetimeSpend` comes from the lifetime
      // fetch above — so skipInsights removes a duplicate Meta request from a batch
      // of twelve concurrent ones. That burst is what throttles, and this call losing
      // the race used to cost the campaign's OBJECTIVE, which silently re-graded a
      // leads campaign as ecom. It also nulls accountStatus below (keyed off
      // campaignDetail.accountId), so a reached spend cap or disabled account goes
      // unreported too. Still non-fatal — resolveObjective downstream recovers the
      // objective from the ad sets or the plan — but it must never be silent again.
      getCampaign(accessToken, metaCampaignId, { datePreset: "maximum", skipInsights: true }).catch((err) => {
        console.warn(`[analysis] campaign detail unavailable for ${metaCampaignId} — objective falls back to ad sets/plan:`, err.message);
        return null;
      }),
      getAdSets(accessToken, metaCampaignId, { ...at(window), includeInsights: true }).catch(() => null),
      getAdsByCampaign(accessToken, metaCampaignId, { ...at(window), includeInsights: true }).catch(() => null),
      // Daily series follows the SELECTED window so the trend line + per-stage
      // sparklines reflect the same dates the numbers do (all-time on analyze →
      // full history). Days with no spend are filtered out downstream.
      getDailyInsights(accessToken, metaCampaignId, at(window)).catch(() => ({ data: [] })),
      // Per-ad daily rows (one per ad per day) for the per-creative trajectory —
      // each creative's CTR / cost / frequency ARC, so the analyzer sees launch →
      // peak → fatigue instead of a flat snapshot. Bounded to the last 30 days (the
      // fatigue window that drives rotation decisions) with a high row limit —
      // getInsightsWithBreakdowns does NOT paginate, and ads × days can be hundreds
      // of rows, so the limit must clear the largest realistic campaign in one page.
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { level: "ad", timeIncrement: 1, ...at("last_30d"), limit: 1000 }).catch(() => ({ data: [] })),
      // Per-AD-SET daily rows. Nothing in the read itself needs these — they exist so the
      // analysis can PERSIST an ad-set daily series (persistLedger). Almost every move Blot
      // recommends lands on an ad set (pause it, edit its placements, add a creative to it),
      // and measureActionOutcomes judges a move against its own entity's daily rows. With no
      // ad-set grain in the ledger every one of those moves measured "inconclusive" forever.
      // Rolling ad rows up would be wrong (reach is deduplicated, so it does not sum), so we
      // ask Meta directly — it rides the same parallel batch, costing latency only if it is
      // the slowest call. Same 30-day window as the ad series.
      getInsightsWithBreakdowns(accessToken, metaCampaignId, { level: "adset", timeIncrement: 1, ...at("last_30d"), limit: 1000 }).catch(() => ({ data: [] })),
      // Per-WORDING rows. An ad ships up to five primary texts and five headlines
      // and Meta chooses between them per impression, so without these Blot has
      // handed Meta a real decision and cannot say what it decided. Two calls
      // because Meta does not combine two asset breakdowns in one request. Both
      // fail open: an account without the breakdown available still analyses.
      getInsightsByAsset(accessToken, metaCampaignId, "body_asset", { ...at(window), limit: 1000 }).catch(() => ({ data: [] })),
      getInsightsByAsset(accessToken, metaCampaignId, "title_asset", { ...at(window), limit: 1000 }).catch(() => ({ data: [] })),
    ]);

    const lifetime = summarizeInsights(lifetimeResult?.data?.[0]);
    const lastActivityDate = lifetime?.dateStop || null;
    // The window the report diagnoses on. All-time → lifetime; otherwise the picked window.
    const current = isAllTime ? lifetime : summarizeInsights(currentResult?.data?.[0]);

    // Account-level health — a spend cap reached, no funds, or a disabled account stops
    // delivery across EVERY campaign even while this one shows "Active". One light call,
    // keyed off the campaign's account id; never let it break the analysis.
    const accountStatus = campaignDetail?.accountId
      ? await getAdAccountSpendingStatus(accessToken, campaignDetail.accountId).catch(() => null)
      : null;

    const out = {
      lifetime,
      last7Days: summarizeInsights(weekResult?.data?.[0]),
      today: summarizeInsights(todayResult?.data?.[0]),
      current,
      window,
      campaignDetail: campaignDetail ? summarizeCampaignDetail(campaignDetail, lifetime?.spend || 0) : null,
      accountStatus,
      adSetSummaries: adSetsResult?.length ? summarizeAdSets(adSetsResult) : null,
      adSummaries: adsResult?.length ? summarizeAds(adsResult) : null,
      // Each ad's full creative as Meta holds it now, for syncAdVersions — the summary cuts the
      // text to 80 characters and keeps one wording, which is not enough to record a version.
      adCreatives: (adsResult || []).map((a) => ({
        id: a.id || null, creativeId: a.creativeId || null, creative: a.creative || null, updatedTime: a.updatedTime || null,
      })),
      dailyTrend: summarizeDailyTrend(dailyResult?.data || [], lastActivityDate),
      // Raw per-day campaign insight rows (each with dateStart + full metrics),
      // kept alongside the summarized trend so the caller can persist them into
      // the ledger (campaign_metrics_daily) — the summary drops the detail the
      // ledger needs. Untouched by existing consumers.
      dailyRaw: dailyResult?.data || [],
      // Raw per-day AD and AD-SET insight rows, for the ledger writer. Same reason
      // dailyRaw exists: the summarized series below drops the columns the ledger stores.
      // Both carry their own ids (the ad-level fetch requests adset_id + campaign_id), so
      // each row transforms into a campaign_metrics_daily row at its own grain.
      adDailyRaw: adDailyResult?.data || [],
      adSetDailyRaw: adSetDailyResult?.data || [],
      // Per-ad daily series keyed by Meta ad id, for the per-creative trajectory.
      // Bounded to the last 30 days; empty for a campaign dark longer than that
      // (its read comes from the retrospective snapshot, not a live arc).
      adDailySeries: groupAdDailySeries(adDailyResult?.data || []),
      // Which of each ad's wordings Meta served, and how each did. Empty for ads
      // that only ever carried one wording, which is every ad built before
      // 2026-08-19.
      wordingResults: readWordingResults([
        ...wordingRows(bodyAssetResult?.data, "primary_text", "bodyAsset"),
        ...wordingRows(titleAssetResult?.data, "headline", "titleAsset"),
      ]),
    };
    // A recent window leaves a paused winner with no numbers, so idle ads get their all-time ones.
    if (!isAllTime) {
      out.adSummaries = await attachIdleAdHistory(accessToken, out.adSummaries, {
        range: at("maximum"), objective: campaignDetail?.objectiveRaw,
      });
    }
    return options.asOf ? asOfState(out, options.asOf) : out;
  } catch (err) {
    console.error("[fetchFreshCampaignData] Failed:", err.message);
    return null;
  }
}

/**
 * The same campaign at lifetime, from a fetch already made for a recent window.
 *
 * ⚠️ ONLY THE WINDOWED HALF IS FETCHED AGAIN. When the 14-day read is too thin the analysis widens
 * to lifetime, and used to repeat all twelve Meta requests to do it. Six of them never depended on
 * the window (lifetime, last 7 days, today, the campaign's settings, the 30-day ad and ad-set
 * daily rows), nor does the account status, so those come from `base`, and the six that did
 * (totals for the window, ad sets, ads, the daily series, both wording breakdowns) are asked at
 * "maximum". Live only: a replay reconstructs statuses per day (asOfState), so it re-fetches whole.
 *
 * @returns {Promise<object|null>} the fetchFreshCampaignData shape at window "maximum"
 */
export async function widenToLifetime(accessToken, metaCampaignId, base) {
  if (!base) return null;
  try {
    const at = { datePreset: "maximum" };
    const [adSetsResult, adsResult, dailyResult, bodyAssetResult, titleAssetResult] = await Promise.all([
      getAdSets(accessToken, metaCampaignId, { ...at, includeInsights: true }).catch(() => null),
      getAdsByCampaign(accessToken, metaCampaignId, { ...at, includeInsights: true }).catch(() => null),
      getDailyInsights(accessToken, metaCampaignId, at).catch(() => ({ data: [] })),
      getInsightsByAsset(accessToken, metaCampaignId, "body_asset", { ...at, limit: 1000 }).catch(() => ({ data: [] })),
      getInsightsByAsset(accessToken, metaCampaignId, "title_asset", { ...at, limit: 1000 }).catch(() => ({ data: [] })),
    ]);
    return {
      ...base,
      // All-time totals are the lifetime fetch base already made.
      current: base.lifetime,
      window: "maximum",
      adSetSummaries: adSetsResult?.length ? summarizeAdSets(adSetsResult) : null,
      adSummaries: adsResult?.length ? summarizeAds(adsResult) : null,
      dailyTrend: summarizeDailyTrend(dailyResult?.data || [], base.lifetime?.dateStop || null),
      dailyRaw: dailyResult?.data || [],
      wordingResults: readWordingResults([
        ...wordingRows(bodyAssetResult?.data, "primary_text", "bodyAsset"),
        ...wordingRows(titleAssetResult?.data, "headline", "titleAsset"),
      ]),
    };
  } catch (err) {
    console.error("[widenToLifetime] Failed:", err.message);
    return null;
  }
}

/**
 * Meta's asset-breakdown rows in the shape readWordingResults reads.
 *
 * `conversions` comes from the same purchase/lead action extraction the rest of
 * the analysis uses, so a per-wording CPA is the same number as an ad's CPA and
 * the two can sit in one report without contradicting each other.
 */
function wordingRows(rows, field, assetKey) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    adId: r.adId,
    adName: r.adName,
    field,
    text: r[assetKey]?.text || null,
    impressions: r.impressions,
    clicks: r.clicks,
    spendCents: r.spend,
    conversions: extractActionValue(r.actions, ACTION_TYPES.PURCHASE)
      || extractActionValue(r.actions, ACTION_TYPES.LEAD)
      || 0,
  }));
}

/**
 * Pull the mid-funnel event counts Meta returns inside the `actions` array.
 * summarizeInsights otherwise drops these — the on-demand analyzer needs them
 * to compute the full acquisition funnel (impressions → clicks → LPV → ATC →
 * checkout → purchase) and localize the bottleneck.
 */
export function extractFunnel(actions, window = null) {
  const empty = {
    landing_page_views: 0, add_to_carts: 0, initiate_checkouts: 0, purchases: 0,
    leads: 0, engagement: 0, video_views: 0, installs: 0, messaging: 0,
  };
  if (!actions || !Array.isArray(actions)) return window ? null : empty;
  /**
   * ⚠️ WITH A WINDOW, `null` MEANS META DID NOT REPORT THAT BASIS — NOT ZERO. A funnel of zeros
   * would read as "nobody who clicked converted", which on an older row or an endpoint that omits
   * the keys is a fabricated catastrophe. Callers must treat null as "cannot tell".
   */
  if (window && !actions.some((a) => a?.[window] !== undefined)) return null;
  const v = (type) => (window ? extractActionValue(actions, type, window) ?? 0 : extractActionValue(actions, type));
  const purchases = v(ACTION_TYPES.PURCHASE) || v(ACTION_TYPES.OMNI_PURCHASE) || 0;
  return {
    landing_page_views: v(ACTION_TYPES.LANDING_PAGE_VIEW),
    add_to_carts: v(ACTION_TYPES.ADD_TO_CART),
    initiate_checkouts: v(ACTION_TYPES.INITIATE_CHECKOUT),
    purchases,
    // First non-zero wins (no double-count): the `lead` aggregate, else instant-form,
    // else website pixel leads.
    leads:
      v(ACTION_TYPES.LEAD) ||
      v(ACTION_TYPES.ONSITE_LEAD_GROUPED) ||
      v(ACTION_TYPES.OFFSITE_PIXEL_LEAD),
    // Non-ecom result events, so the analyzer can score leads/engagement/app
    // campaigns on the metric they actually optimize for.
    engagement: v(ACTION_TYPES.POST_ENGAGEMENT) || v(ACTION_TYPES.PAGE_ENGAGEMENT),
    video_views: v(ACTION_TYPES.VIDEO_VIEW),
    installs: v(ACTION_TYPES.APP_INSTALL) || v(ACTION_TYPES.MOBILE_APP_INSTALL),
    messaging: v(ACTION_TYPES.MESSAGING_FIRST_REPLY),
    // Every standard conversion event this row reported, keyed by action name. The named
    // stages above are the objective FAMILY's funnel; this is how the analyzer counts the
    // event the campaign actually optimizes for, which may be none of them (a leads
    // campaign buying Schedule, Contact or Start Trial). Only events with a real row are
    // present, so an absent key is "Meta reported nothing" and not a measured zero.
    // Consumed via stageCount's `event:` keys — see resolveResultProfile.
    events: standardEventCounts(actions, window),
  };
}

/**
 * Meta returns outbound clicks as an action array even at the top level, so sum it.
 *
 * ⚠️ OUTBOUND CLICKS AND LINK CLICKS ARE DIFFERENT NUMBERS AND THE PLAN GRADES AGAINST OUTBOUND.
 * A link click is someone clicking the link; an OUTBOUND click is someone actually leaving Meta
 * and reaching the site. They are identical on a campaign pointing at a website and wildly apart
 * on one pointing at an on-Meta destination like an Instant Form, where the form opens without
 * anyone ever leaving. Measured across every campaign in the account (2026-09-21), link clicks ran
 * 19%, 61% and 65% above outbound on three campaigns and matched exactly on five.
 *
 * The plan's click band is outbound by DECLARATION, not by inference — funnelTaxonomy.constants
 * names it "Click-through rate (outbound)" and its `requires` comment says `outbound_click is
 * Meta-native`. The analyzer had no outbound figure at all, so funnelVsPlan compared a link-click
 * rate to an outbound band: one 36,048-impression campaign read 0.99% and "in range" where its
 * outbound rate was 0.60%, under the band's 0.8% floor.
 */
function sumOutboundClicks(row) {
  const arr = row?.outboundClicks || row?.raw?.outbound_clicks || [];
  if (!Array.isArray(arr)) return 0;
  return arr.reduce((sum, v) => sum + (parseInt(v?.value, 10) || 0), 0);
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
    /**
     * Link clicks (clicks to the destination), NOT all clicks. The funnel's clicks →
     * landing-page-view step must divide by these: landing page views only fire from link clicks,
     * so dividing by ALL clicks (which include reactions, comments, expands, page likes)
     * systematically understates the rate and falsely flags the landing page as the leak.
     *
     * ⚠️ FROM THE SAME `actions` ARRAY AS EVERY STAGE IT IS COMPARED WITH. Meta reports link clicks
     * twice: `actions[link_click]`, on the ad set's attribution window, and the top-level
     * `inline_link_clicks`, on inline attribution. This read `inline_link_clicks` while
     * `extractFunnel` below takes landing_page_views, add_to_carts and the rest from `actions` — so
     * the landing-page rate divided an actions-basis numerator by an inline-basis denominator, and
     * `campaign_metrics_daily.link_clicks` (also from `actions`) disagreed with the live read on the
     * same campaign. A rate whose halves come from two attribution bases is not a rate.
     *
     * Order is deliberate: actions first for that consistency, inline second because it is a core
     * field present when the action type is absent, all clicks last so the funnel never divides by 0.
     */
    linkClicks:
      extractActionValue(actions, ACTION_TYPES.LINK_CLICK)
      || row.inlineLinkClicks
      || (row.raw?.inline_link_clicks ? parseInt(row.raw.inline_link_clicks, 10) : 0),
    // People who actually LEFT Meta and reached the site — what the plan's click band is stated in,
    // and 0 on an on-Meta destination even when link clicks are healthy. See sumOutboundClicks.
    outboundClicks: sumOutboundClicks(row),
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
    /**
     * ⚠️ THE SAME FUNNEL, COUNTED ON CLICKS ONLY. The difference between this and `funnel` above is
     * people who SAW the ad, never clicked, and converted anyway — 115 of 314 purchases on the live
     * campaign, 37%. Without it, the conversion rate divides a view-inclusive numerator by a
     * click-only denominator and is not a rate at all.
     *
     * Null when Meta did not report the basis (an older row, an endpoint that omits the keys), which
     * is "cannot tell" and never "nobody who clicked converted".
     */
    funnelClicked: extractFunnel(actions, CLICK_ONLY_WINDOW),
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

/**
 * Whether this ad set is CONFIGURED to credit a conversion to someone who only SAW the ad.
 *
 * ⚠️ WE ALREADY HAVE THIS AND WERE THROWING IT AWAY. Blot sets `attribution_spec` itself when it
 * pushes an ad set (attributionPresets.js, default 7-day click + 1-day view) and reads it straight
 * back off Meta — and `formatAttributionWindow` flattened it into the string "7-day click, 1-day
 * view", so the one fact code could branch on was gone. Recovering it needs no new API call and none
 * of the `action_attribution_windows` risk.
 *
 * ⚠️ THIS IS A FACT ABOUT THE CONFIGURATION, NOT A COUNT. It says the ad set is SET UP to credit
 * view-throughs, which is verified and actionable — the owner can switch to click-only. It does NOT
 * say how many of the reported conversions were view-through: that depends on which basis Meta
 * reports when `action_attribution_windows` is omitted, which is unverified. See insights.js.
 */
/**
 * ⚠️ THREE EVENT TYPES CREDIT A NON-CLICKER, NOT ONE. The live spec on ad account
 * act_1549034349341999 reads `7-day click, 1-day view, 1-day Engaged Video View` — so
 * `ENGAGED_VIDEO_VIEW` is a real third entry, and checking only `VIEW_THROUGH` would report
 * "click-only" on a spec that credits someone who merely watched. Anything that is not
 * CLICK_THROUGH credits a conversion without a click, so the test is the absence of a click.
 */
const CLICK_EVENT_TYPE = "CLICK_THROUGH";

function attributionCreditsViews(spec) {
  if (!Array.isArray(spec) || !spec.length) return null;
  const types = spec.map((e) => e?.event_type).filter(Boolean);
  if (!types.length) return null;
  return types.some((t) => t !== CLICK_EVENT_TYPE);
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
    // ⚠️ THE RAW ENUM AND THE PIXEL ID, NOT JUST THE PRETTY LABEL. Asking "has this
    // campaign's event ever actually fired" means looking up ONE event on ONE pixel,
    // and "Complete Registration" matches nothing on either side of that lookup.
    // See services/analysis/onDemand/measurement.js.
    event_code: po?.custom_event_type || null,
    custom_event_str: po?.custom_event_str || null,
    pixel_id: po?.pixel_id || null,
    destination: entity.destinationType ? humanizeCode(entity.destinationType) : null,
    // ⚠️ AND THE RAW ENUM, for the same reason the comment above gives about the event code.
    // "On Ad" is a label; `ON_AD` is what decides whether an outbound-click band describes this
    // campaign at all, and whether zero arrivals means an Instant Form or a broken website.
    destination_code: entity.destinationType || null,
    attribution_window: formatAttributionWindow(entity.attributionSpec),
    // The machine-readable half of the line above — null when Meta reported no spec at all.
    attribution_credits_views: attributionCreditsViews(entity.attributionSpec),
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

  // Spend cap = the TOTAL this campaign is allowed to spend, separate from a daily budget.
  // When lifetime spend reaches it, Meta stops delivery even though status stays "Active" —
  // a common, silent reason a campaign goes dark. Both values are in cents, so they compare
  // directly. We carry the cap + a reached flag so the analyzer can name the cause instead of
  // guessing (a daily-budget campaign has lifetimeBudget 0, so the lifetime-budget check misses it).
  const spendCap = campaign.spendCap ?? null;
  const spendCapReached = spendCap > 0 && lifetimeSpend > 0 ? lifetimeSpend >= spendCap * 0.98 : false;

  return {
    effectiveStatus: campaign.effectiveStatus,
    objective: campaign.objective,
    dailyBudget,
    lifetimeBudget: campaign.lifetimeBudget,
    budgetRemaining: campaign.budgetRemaining,
    spendCap,
    spendCapReached,
    lifetimeSpend,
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
    // Under ABO the bid strategy lives HERE, not on the campaign, so a campaign-level
    // read alone reports "not set" for every ad set the owner actually tuned.
    bidStrategy: as.bidStrategy || null,
    targeting: summarizeTargeting(as.targeting),
    // ⚠️ THE RAW AGE BOUNDS AS WELL AS THE SENTENCE. `targeting` above is a display string
    // ("25-55 | M/F | United States") and the plan stores `age_min`/`age_max` as numbers, so
    // comparing the two for drift would compare a sentence against a pair of integers and report
    // a change on every campaign forever. Drift needs the numbers; the reader keeps the sentence.
    ageRange: as.targeting?.ageMin || as.targeting?.ageMax
      ? { min: as.targeting.ageMin ?? 18, max: as.targeting.ageMax ?? 65 }
      : null,
    // Automatic (Advantage+) vs manual placements — tells Blot whether a placement cut is
    // even a sane move (with Advantage+, Meta already reallocates and cuts usually hurt).
    placements: summarizePlacements(as.targeting),
    // Advantage+ Audience on/off — tells Blot whether the age/gender SEGMENTS are Meta's AI
    // allocation (the ad-set age/gender were only a suggestion) or a dial the owner actually set.
    audience: summarizeAudience(as.targeting),
    // The window conversions are credited on (e.g. "7-day click, 1-day view"). A short window
    // under-reports, so ROAS/CPA must be read in its light.
    attribution_window: formatAttributionWindow(as.attributionSpec),
    // What this ad set optimizes for (the event = the identity of its "result").
    optimization: summarizeOptimization(as),
    spend: as.insights?.spend || 0,
    impressions: as.insights?.impressions || 0,
    reach: as.insights?.reach || 0,
    frequency: as.insights?.frequency || 0,
    clicks: as.insights?.clicks || 0,
    conversions: as.insights?.conversions || 0,
    costPerResult: as.insights?.costPerResult || 0,
    ctr: as.insights?.ctr || 0,
    cpm: as.insights?.cpm || 0,
    roas: as.insights?.purchaseRoas || 0,
    // This ad set's own funnel, so a leak (audience/placement) localizes here.
    funnel: entityFunnel(as.insights),
  }));
}

// Percent to one decimal, null when the denominator is empty — a rate is never faked from
// zero volume. Used for the per-entity funnel + creative rates the LLM reads.
function pctRate(num, den) {
  return den > 0 ? Math.round((num / den) * 1000) / 10 : null;
}

// Per-entity acquisition funnel — raw counts impressions → results PLUS the rates a media
// buyer scans for a leak, built from the entity's OWN insights. We surface ALL of it (every
// stage, every ad and ad set) and let Blot weigh significance by volume; nothing is dropped
// for a small sample (the prompt steers that — "2 results is noise, say so"). LPV rate divides
// by LINK clicks (only link clicks load the page), so a low rate here is the landing-page leak,
// not an artifact of reactions/comments inflating the raw click count.
function entityFunnel(insights) {
  if (!insights) return null;
  const actions = insights.actions || [];
  const impressions = insights.impressions || 0;
  const clicks = insights.clicks || 0;
  const linkClicks = extractActionValue(actions, ACTION_TYPES.LINK_CLICK) || clicks || 0;
  const f = extractFunnel(actions);
  return {
    impressions,
    clicks,
    link_clicks: linkClicks,
    landing_page_views: f.landing_page_views,
    add_to_carts: f.add_to_carts,
    initiate_checkouts: f.initiate_checkouts,
    purchases: f.purchases,
    leads: f.leads,
    // The two rates that localize a leak: did the ad earn the click, and did the click load
    // the page. The rest of the chain (ATC → checkout → purchase) Blot reads off the counts.
    link_ctr_pct: pctRate(linkClicks, impressions),
    lpv_rate_pct: pctRate(f.landing_page_views, linkClicks),
  };
}

// Video creative read — the leak signals for motion. Hook (thumbstop) = did the first frames
// stop the scroll; hold = did they keep watching. Stills have no watch-time, so their "hook"
// is the CTR + Meta's rankings instead (handled on the ad summary, not here).
function videoCreativeRead(insights) {
  if (!insights) return null;
  const impr = insights.impressions || 0;
  const threeSec = extractActionValue(insights.actions || [], ACTION_TYPES.VIDEO_VIEW);
  const thru = insights.thruPlays || 0;
  return {
    three_sec_views: threeSec,
    thru_plays: thru,
    hook_rate_pct: pctRate(threeSec, impr),
    hold_rate_pct: pctRate(thru, impr),
  };
}

// Auto (Advantage+) vs manual placements. Empty publisher_platforms + positions = Meta picks
// the placements (Advantage+ Placements), the 2026 default where manual exclusions usually
// RAISE cost. Surfaced so Blot knows whether a "cut this placement" move is even on the table.
function summarizePlacements(t) {
  if (!t) return null;
  const platforms = t.publisherPlatforms || [];
  const positions = [...(t.facebookPositions || []), ...(t.instagramPositions || [])];
  const isAuto = platforms.length === 0 && positions.length === 0;
  return {
    mode: isAuto ? "advantage_plus_automatic" : "manual",
    platforms: platforms.length ? platforms : null,
    positions: positions.length ? positions.slice(0, 8) : null,
  };
}

// Advantage+ Audience on/off, read off targeting_automation.advantage_audience (1 = on, the
// 2026 prospecting default and what Blot's own plan builders set). When ON, the ad set's age and
// gender are a SUGGESTION/floor Meta can deliver past — so the age/gender breakdown in `segments`
// is Meta's allocation, NOT a target the owner picked. Surfaced so Blot knows a "re-weight by
// age/gender" move means overriding the algorithm, and can weigh that tradeoff itself. The raw
// Meta targeting object rides on `targeting.raw` (extractTargetingSummary keeps it). null when the
// flag isn't present (older campaigns / objectives that don't expose it).
function summarizeAudience(t) {
  if (!t) return null;
  const aa = t.raw?.targeting_automation?.advantage_audience;
  const mode = aa === 1 ? "advantage_plus" : aa === 0 ? "manual" : null;
  if (mode == null) return null;
  return { mode };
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
      // Ad-set id is the only clean grouping unit for a winner read — ads in
      // different sets ran against different audiences, so their CPAs aren't
      // comparable. evaluateAdCohort groups on this.
      adsetId: ad.adsetId || ad.adset_id || null,
      adsetName: ad.adsetName || null,
      effectiveStatus: ad.effectiveStatus,
      // When this creative first went live — the bench-freshness signal for the
      // ongoing test program (how old is each ad, when did new creative last enter).
      createdTime: ad.createdTime || ad.created_time || null,
      format,
      headline: c.headline || c.title || null,
      body: c.body ? (c.body.length > 80 ? c.body.slice(0, 80) + "..." : c.body) : null,
      cta: c.callToActionDisplay || c.callToAction || null,
      imageUrl: c.imageUrl || c.thumbnailUrl || null,
      spend: ad.insights?.spend || 0,
      impressions: ad.insights?.impressions || 0,
      reach: ad.insights?.reach || 0,
      frequency: ad.insights?.frequency || 0,
      clicks: ad.insights?.clicks || 0,
      ctr: ad.insights?.ctr || 0,
      cpm: ad.insights?.cpm || 0,
      conversions: ad.insights?.conversions || 0,
      costPerResult: ad.insights?.costPerResult || 0,
      // Meta's three relative creative grades — for a STILL these are the creative-quality
      // signal (no watch-time to read), alongside CTR.
      qualityRanking: ad.qualityRankings?.interpretation?.quality || null,
      engagementRanking: ad.qualityRankings?.interpretation?.engagementRate || null,
      conversionRanking: ad.qualityRankings?.interpretation?.conversionRate || null,
      // This ad's own funnel, so a leak can be localized to the creative, not just the campaign.
      funnel: entityFunnel(ad.insights),
      // Motion-only creative read (hook + hold). null for stills/carousels — their read is
      // CTR + the rankings above.
      video: format === "Video" ? videoCreativeRead(ad.insights) : null,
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

// Purchase / omni-purchase revenue credited to a single day's insight row.
function rowConversionValue(row) {
  const actionValues = row.actionValues || row.raw?.action_values || [];
  if (!Array.isArray(actionValues)) return 0;
  const pv = actionValues.find((a) => a.action_type === "purchase" || a.action_type === "omni_purchase");
  return pv ? parseFloat(pv.value) || 0 : 0;
}

/**
 * Raw insight rows → the per-day series the analyzer buckets (funnel-over-time,
 * per-creative trajectory). One row per day, sorted ascending. spend stays in
 * cents, value in dollars, funnel carries the mid-funnel event counts. Shared by
 * the campaign daily trend and the per-ad daily series so both read identically.
 */
export function toDailySeries(rows = []) {
  return [...rows]
    .sort((a, b) => (a.dateStart || "").localeCompare(b.dateStart || ""))
    .map((row) => ({
      date: row.dateStart || row.dateStop || null,
      impressions: row.impressions || 0,
      clicks: row.clicks || 0,
      // Link clicks per day, on the SAME `actions` basis as the snapshot and as this row's own
      // funnel below — see the note in summarizeInsights. The trend and the snapshot disagreeing
      // about one campaign's click count is how a flat CTR reads as a decline.
      linkClicks:
        extractActionValue(row.actions || row.raw?.actions || [], ACTION_TYPES.LINK_CLICK)
        || row.inlineLinkClicks
        || (row.raw?.inline_link_clicks ? parseInt(row.raw.inline_link_clicks, 10) : 0),
      outboundClicks: sumOutboundClicks(row),
      reach: row.reach || 0,
      frequency: row.frequency || 0, // impressions / reach for the day (per-day fatigue read)
      spend: row.spend || 0, // cents
      value: rowConversionValue(row), // dollars
      funnel: extractFunnel(row.actions || row.raw?.actions || []),
    }));
}

// Per-ad daily rows (level:"ad", time_increment:1) → { [adId]: dailySeries },
// each series in the same shape as the campaign daily trend. Lets the analyzer
// read each creative's arc (launch → peak → fatigue) rather than one snapshot.
export function groupAdDailySeries(rows = []) {
  const byAd = new Map();
  for (const r of rows) {
    const id = r.adId;
    if (!id) continue;
    if (!byAd.has(id)) byAd.set(id, []);
    byAd.get(id).push(r);
  }
  const out = {};
  for (const [id, rs] of byAd) out[id] = toDailySeries(rs);
  return out;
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

  const dailyConversionValue = sorted.map(rowConversionValue);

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
  // result-metric trend line (same shape used for the per-ad trajectory).
  const daily = toDailySeries(sorted);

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
