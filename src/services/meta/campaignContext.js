/**
 * Campaign context for the AI (campaign chat)
 *
 * Fetches campaign, ad sets, and ads (with creatives/copy and assets) on the server
 * at message-send time so the model can answer questions about campaign, ad sets,
 * ads, copy, and assets. Single source of truth; no client/server drift.
 *
 * Used only by the chat stream route when conversation.metadata.campaign_id is set.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { getMetaIntegration, getAdCurrency, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { formatMoney } from "@/lib/utils/money";
import { getAdAccountSpendingStatus } from "./campaigns/read";
import { buildAccountSpendBlock } from "@/services/analysis/campaignContextFormatters";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { getCampaign } from "./campaigns";
import { getAdSets } from "./adsets";
import { getAdsByCampaign } from "./ads";
import {
  FUNNEL_ORDER,
  primaryTierKey,
  tierActionType,
  tierLabel,
  tierUnit,
  tierValue,
} from "@/lib/ads/metrics/adResults";
import {
  getInsightsByDemographics,
  getInsightsByCountry,
  getInsightsByRegion,
  getInsightsByPlacement,
  getInsightsByDevice,
  extractActionValue,
  ACTION_TYPES,
} from "./insights";

/**
 * Fetch campaign, ad sets, and ads and build a serializable summary for the AI.
 * Includes copy (title, body, headline, CTA) and asset references (image, video).
 *
 * @param {string} campaignId - Meta campaign ID
 * @param {Object} options - Optional: { datePreset }
 * @returns {Promise<{ summary: string, error?: string, status?: number }>}
 */
export async function fetchCampaignContext(campaignId, options = {}) {
  const { integration, supabase, error: intError, status: intStatus } = await getMetaIntegration();

  if (intError || !integration) {
    return { summary: "", error: intError || "Meta integration not found", status: intStatus || 500 };
  }

  const datePreset = options.datePreset || "maximum";
  const token = integration.access_token;

  try {
    const [
      campaign,
      adSets,
      ads,
      demographicsRes,
      countryRes,
      regionRes,
      placementRes,
      deviceRes,
    ] = await Promise.all([
      getCampaign(token, campaignId, { datePreset }),
      getAdSets(token, campaignId, { datePreset, includeInsights: true }),
      getAdsByCampaign(token, campaignId, { datePreset, includeInsights: true }),
      getInsightsByDemographics(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByCountry(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByRegion(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByPlacement(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByDevice(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
    ]);

    /**
     * ⚠️ THE CAMPAIGN'S OWN AD ACCOUNT, NOT THE DEFAULT. A campaign in another of the
     * owner's accounts reported the default account's spend limit and currency under
     * this campaign's name. Meta names the account on the campaign; our campaigns
     * table does not store it.
     */
    const owner = await campaignAccountRow(campaign, integration);
    // Account-wide spend cap — the limit that throttles every campaign when hit.
    // Injected so chat answers "what's my spend cap?" from data, not a tool call.
    const accountSpend = owner.adAccountId
      ? await getAdAccountSpendingStatus(owner.row.access_token, owner.adAccountId).catch(() => null)
      : null;

    // Diagnostic: breakdown row counts. 0 across the board on a campaign that DID deliver points at
    // an empty/failed live breakdown fetch (e.g. a dormant "In Meta drafts" campaign) — distinct
    // from a thrown error, which getInsightsWithBreakdowns logs as "[Meta] Failed to fetch insights".
    dogfoodLog(
      `[BLOT DOGFOOD] breakdown rows for ${campaignId}: demo=${demographicsRes?.data?.length || 0} country=${countryRes?.data?.length || 0} region=${regionRes?.data?.length || 0} placement=${placementRes?.data?.length || 0} device=${deviceRes?.data?.length || 0} | adSets=${(adSets || []).length} ads=${(ads || []).length}`,
    );

    const summary = buildFullContextSummary(campaign, adSets || [], ads || [], {
      demographics: demographicsRes?.data || [],
      geographic: {
        country: countryRes?.data || [],
        region: regionRes?.data || [],
      },
      placement: placementRes?.data || [],
      device: deviceRes?.data || [],
      accountSpend,
      // Fallback unit when the live spend-status call failed — every figure in
      // the summary is in the ad account's currency either way.
      currency: getAdCurrency(owner.row),
    });
    // `ads` rides back alongside the rendered summary so callers can join the live ad
    // ids to Blot's own records (the creative genome) without a second Meta fetch.
    return { summary, ads: ads || [] };
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return { summary: "", error: errMsg, status: errStatus };
  }
}

/**
 * The connected row for the account a campaign lives in, and that account's id.
 * Falls back to the resolved row when Meta did not name the account or the owner
 * has not connected it to Blot.
 */
async function campaignAccountRow(campaign, fallback) {
  const raw = campaign?.accountId ? String(campaign.accountId) : null;
  const adAccountId = raw ? (raw.startsWith("act_") ? raw : `act_${raw}`) : fallback.ad_account_id;
  if (!adAccountId || adAccountId === fallback.ad_account_id) return { row: fallback, adAccountId };
  const { integration } = await getMetaIntegration(adAccountId);
  return { row: integration || fallback, adAccountId };
}

/**
 * Fetch + render JUST the breakdown sections (demographics, geo, placement, device) for a campaign.
 * Shared so the runBlot context builder (assembleCampaignContext) can include placement/geo/device
 * data when analyzing — without it, a campaign you're VIEWING (vs one you pinned via a card) had no
 * breakdowns and Blot would say "I don't have placement data." Returns "" if nothing loads.
 */
export async function buildBreakdownSections(accessToken, campaignId, options = {}) {
  if (!accessToken || !campaignId) return "";
  const datePreset = options.datePreset || "maximum";

  try {
    // The objective names which metric this campaign is FOR, so that column can
    // be carried even when it is zero everywhere. Callers holding it pass it in;
    // the rest resolve it here, in the same Promise.all as the five breakdown
    // calls, so the extra field costs no wall-clock.
    const [demoRes, countryRes, regionRes, placementRes, deviceRes, objective] = await Promise.all([
      getInsightsByDemographics(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByCountry(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByRegion(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByPlacement(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByDevice(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      options.objective
        ? Promise.resolve(options.objective)
        : createMetaClient(accessToken)
            .request(`/${campaignId}`, { params: { fields: "objective" } })
            .then((r) => r.objective || null)
            .catch(() => null),
    ]);
    const demo = demoRes?.data || [];
    const country = countryRes?.data || [];
    const region = regionRes?.data || [];
    const placement = placementRes?.data || [];
    const device = deviceRes?.data || [];
    dogfoodLog(
      `[BLOT DOGFOOD] breakdown rows for ${campaignId}: demo=${demo.length} country=${country.length} region=${region.length} placement=${placement.length} device=${device.length}`,
    );
    const parts = [];
    if (demo.length) parts.push(buildDemographicsSection(demo, objective));
    if (country.length || region.length) parts.push(buildGeographicReport(country, region, objective));
    if (placement.length) parts.push(buildPlacementSection(placement, objective));
    if (device.length) parts.push(buildDeviceSection(device, objective));
    return parts.join("\n\n");
  } catch (err) {
    console.error("[buildBreakdownSections] Failed:", err.message);
    return "";
  }
}

const fmt = (n) => (n == null || n === "" ? "—" : String(n));

/**
 * The conversion metrics a breakdown carries, as NAMED columns.
 *
 * ⚠️ THIS USED TO SUBSTITUTE ONE NUMBER. It resolved a single "result" tier and
 * printed each row's value under the bare word "Results" — so a leads campaign
 * with no leads reported its LINK CLICKS as results, and the day the first lead
 * landed the tier flipped and every row's "Results" fell ~90% while the
 * campaign was in fact improving. The model was reading a metric whose meaning
 * moved under it, and it could not tell, because it only ever saw one number.
 *
 * Every metric is now named and carried side by side. The objective's own
 * result is ALWAYS a column even when it is zero everywhere — that zero IS the
 * finding, and the model needs to see it next to the clicks that did happen to
 * say anything useful about why. Any other conversion that fired anywhere joins
 * it. Restricting the model to one pre-chosen number is what created the dead
 * end; the whole funnel per row is what removes it.
 */
const rowActions = (row) => row.actions ?? row.raw?.actions ?? [];

function resolveMetricColumns(rows = [], objective) {
  const primary = primaryTierKey(objective);
  return FUNNEL_ORDER
    .filter((key) => key === primary || rows.some((r) => tierValue(rowActions(r), key) > 0))
    .map((key) => ({ key, label: tierLabel(key), primary: key === primary }));
}

/** One line telling the model what the columns are and that a 0 is real. */
function metricsNote(columns, objective) {
  const primary = columns.find((c) => c.primary);
  const names = columns.map((c) => c.label).join(", ");
  return (
    `Metrics per row: ${names}. Each is counted separately and named — nothing is ` +
    `substituted for anything else.` +
    (primary
      ? ` ${primary.label} is what this campaign optimizes for, so a 0 there is a real ` +
        `measurement (nobody converted), not missing data — read it against the clicks and ` +
        `views on the same row.`
      : "") +
    ` Cost for any metric without its own cost column is spend ÷ that metric.`
  );
}

/** Cost per the primary metric, anchored to the alias its count came from. */
function primaryCost(row, primaryKey) {
  if (!primaryKey) return null;
  const actions = rowActions(row);
  const count = tierValue(actions, primaryKey);
  if (!count) return null;
  const type = tierActionType(actions, primaryKey);
  const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
  const hit = (cpa || []).find((x) => x.action_type === type);
  if (hit?.value != null) return Math.round(parseFloat(hit.value) * 100);
  return typeof row.spend === "number" ? Math.round(row.spend / count) : null;
}

/**
 * Money for this context block, bound to the ad account's currency.
 *
 * ⚠️ EVERY FIGURE BELOW IS IN THE ACCOUNT'S CURRENCY, NOT DOLLARS. Meta bills
 * each ad account in its own, so this whole summary — which goes straight into
 * the chat prompt — was telling the model a German account's euros were dollars.
 * `money` is threaded rather than read from a module global so two accounts in
 * one process can never bleed into each other.
 */
function makeMoney(currency) {
  return (cents) => (cents != null ? formatMoney(cents, currency, { precision: "exact" }) : "—");
}

/** "Link clicks: 8 | Landing views: 3 | Leads: 0 | Cost/lead: —" */
function renderMetrics(row, columns, money) {
  const parts = columns.map((c) => `${c.label}: ${tierValue(rowActions(row), c.key)}`);
  const primary = columns.find((c) => c.primary);
  if (primary) {
    parts.push(`Cost/${tierUnit(primary.key)}: ${money(primaryCost(row, primary.key))}`);
  }
  return parts.join(" | ");
}

/**
 * Build full context: campaign + all breakdowns + ad sets + ads.
 */
function buildFullContextSummary(campaign, adSets, ads, breakdowns = {}) {
  const {
    demographics = [],
    geographic = {},
    placement = [],
    device = [],
    accountSpend = null,
    currency = null,
  } = breakdowns;
  const { country: countryRows = [], region: regionRows = [] } = geographic;
  // Raw Meta objective (OUTCOME_LEADS…) — it names which metric the campaign is
  // FOR, so that column is always carried even when it is zero.
  const objective = campaign?.objectiveRaw || campaign?.objective || null;
  // Meta's own answer first (it reports the account's currency on the spend
  // status), then what we stored at connect time, then the historical default.
  const money = makeMoney(accountSpend?.currency || currency || "USD");
  const parts = [];

  if (campaign) {
    parts.push(buildCampaignSection(campaign, adSets || [], money));
  }
  if (accountSpend) {
    parts.push(buildAccountSpendBlock(accountSpend, "### Account spending limit (account-wide — caps EVERY campaign, not just this one)", money));
  }

  if (demographics.length) {
    parts.push(buildDemographicsSection(demographics, objective, money));
  }

  if (countryRows.length || regionRows.length) {
    parts.push(buildGeographicReport(countryRows, regionRows, objective, money));
  }

  if (placement.length) {
    parts.push(buildPlacementSection(placement, objective, money));
  }

  if (device.length) {
    parts.push(buildDeviceSection(device, objective, money));
  }

  if (adSets?.length) {
    parts.push(buildAdSetsSection(adSets, money));
  }

  if (ads?.length) {
    parts.push(buildAdsSection(ads, money));
  }

  return parts.join("\n\n");
}

/** Single geographic performance report: country + region (state/province) for AI geo analysis. */
function buildGeographicReport(countryRows, regionRows, objective, money) {
  const columns = resolveMetricColumns([...(countryRows || []), ...(regionRows || [])], objective);
  const lines = [
    "## Geographic performance report (user location)",
    "Use this to see where users are (country and region/state/province), who converts best by location, and efficiency by geography.",
    metricsNote(columns, objective),
    "",
  ];
  if (countryRows.length) {
    lines.push("### By country", "");
    countryRows.forEach((row) => {
      const country = row.country ?? row.raw?.country ?? "—";
      const spend = money(row.spend);
      const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
      lines.push(
        `- ${country}: Spend ${spend} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr} | ${renderMetrics(row, columns, money)}`
      );
    });
    lines.push("");
  }
  if (regionRows.length) {
    lines.push("### By region (state / province)", "");
    regionRows.forEach((row) => {
      const region = row.region ?? row.raw?.region ?? "—";
      const spend = money(row.spend);
      const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
      lines.push(
        `- ${region}: Spend ${spend} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr} | ${renderMetrics(row, columns, money)}`
      );
    });
  }
  return lines.join("\n");
}

function buildPlacementSection(rows, objective, money) {
  const columns = resolveMetricColumns(rows, objective);
  const lines = [
    "## Campaign performance by placement (platform + position)",
    "e.g. Facebook Feed, Instagram Stories, Audience Network.",
    metricsNote(columns, objective),
    "",
  ];
  rows.forEach((row) => {
    const platform = row.publisherPlatform ?? row.raw?.publisher_platform ?? "—";
    const position = row.platformPosition ?? row.raw?.platform_position ?? "—";
    const spend = money(row.spend);
    lines.push(
      `- ${platform} | ${position}: Spend ${spend} | Impressions: ${fmt(row.impressions)} | Clicks: ${fmt(row.clicks)} | CTR: ${row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—"} | ${renderMetrics(row, columns, money)}`
    );
  });
  return lines.join("\n");
}

function buildDeviceSection(rows, objective, money) {
  const columns = resolveMetricColumns(rows, objective);
  const lines = ["## Campaign performance by device", metricsNote(columns, objective), ""];
  rows.forEach((row) => {
    const deviceName = row.devicePlatform ?? row.raw?.device_platform ?? "—";
    const spend = money(row.spend);
    lines.push(
      `- ${deviceName}: Spend ${spend} | Impressions: ${fmt(row.impressions)} | Clicks: ${fmt(row.clicks)} | ${renderMetrics(row, columns, money)}`
    );
  });
  return lines.join("\n");
}

function buildDemographicsSection(rows, objective, money) {
  const columns = resolveMetricColumns(rows, objective);
  const lines = [
    "## Campaign performance by demographics (age, gender)",
    "Use this to see who converts best and impression efficiency (CTR) by segment.",
    metricsNote(columns, objective),
    "",
  ];
  rows.forEach((row) => {
    const age = row.age ?? row.raw?.age ?? "—";
    const gender = row.gender ?? row.raw?.gender ?? "—";
    const spend = money(row.spend);
    const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
    lines.push(
      `- ${age}, ${gender}: Spend ${spend} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr} | ${renderMetrics(row, columns, money)}`
    );
  });
  return lines.join("\n");
}

function buildCampaignSection(campaign, adSets = [], money = makeMoney('USD')) {
  const { name, id, objective, status, effectiveStatus, insights, hasIssues, issuesInfo, dailyBudget, lifetimeBudget } = campaign;

  // Budget model decides where a scale acts. CBO (Advantage+ Campaign Budget) holds budget
  // at the campaign and no ad set carries its own; ABO holds budget per ad set. On CBO you
  // scale the campaign and NEVER reallocate across ad sets (Meta already auto-allocates).
  const campaignHasBudget = (dailyBudget || 0) > 0 || (lifetimeBudget || 0) > 0;
  const adSetHasBudget = (adSets || []).some((a) => (a.dailyBudget || 0) > 0 || (a.lifetimeBudget || 0) > 0);
  const isCbo = campaignHasBudget ? !adSetHasBudget : adSetHasBudget ? false : null;
  const budgetCents = dailyBudget || lifetimeBudget || null;
  const budgetPeriod = dailyBudget ? "daily" : lifetimeBudget ? "lifetime" : null;
  dogfoodLog(
    `[BLOT DOGFOOD] pinned budget-setup: model=${isCbo === true ? "CBO" : isCbo === false ? "ABO" : "unknown"} campaign_budget_cents=${budgetCents ?? "none"} ad_sets=${(adSets || []).length}`,
  );

  const lines = [
    "## Campaign",
    `Name: ${name}`,
    `ID: ${id}`,
    `Objective: ${objective || "—"}`,
    `Status: ${status} (effective: ${effectiveStatus || "—"})`,
    hasIssues && issuesInfo?.length ? `Delivery issues: ${issuesInfo.map((i) => i.error_summary || i.error_message).filter(Boolean).join("; ") || "Yes"}` : null,
    "",
    "### Budget setup (use this for any budget move)",
    `Budget model: ${isCbo === true ? "CBO — Advantage+ Campaign Budget (budget at the campaign; Meta allocates across ad sets)" : isCbo === false ? "ABO — budget set per ad set" : "unknown"}`,
    campaignHasBudget ? `Campaign ${budgetPeriod} budget: ${money(budgetCents)} (current_budget_cents: ${budgetCents})` : "Campaign carries no budget (it is on the ad sets)",
    isCbo === true
      ? "To scale: change the CAMPAIGN budget (entity_type=campaign, entity_id is the ID above, current_budget_cents as shown). NEVER reallocate across ad sets — Meta already does that."
      : isCbo === false
        ? "To scale: change the winning AD SET's budget (entity_type=adset). Reallocating budget between ad sets is valid here."
        : "Budget model unclear — confirm CBO vs ABO with the owner before any budget move.",
    "",
    "### Campaign performance (lifetime / maximum)",
  ].filter(Boolean);

  if (insights) {
    const spend = money(insights.spend);
    const cpr = money(insights.costPerResult);
    lines.push(
      `Spend: ${spend}`,
      `Impressions: ${fmt(insights.impressions)}`,
      `Reach: ${fmt(insights.reach)}`,
      `Clicks: ${fmt(insights.clicks)}`,
      `Results (conversions): ${fmt(insights.conversions)}`,
      `Cost per result: ${cpr}`,
      `CTR: ${insights.ctr != null ? `${Number(insights.ctr).toFixed(2)}%` : "—"}`,
      `Frequency: ${fmt(insights.frequency)}`
    );
  } else {
    lines.push("No insights available.");
  }

  return lines.join("\n");
}

/**
 * Render the FULL live settings for one ad set (from the transformed Meta ad
 * set), so a pinned chat sees every knob the plan surface exposes — optimization
 * event, destination, detailed interests, custom audiences, placements,
 * languages, schedule, attribution — in real time, not just age/gender/geo.
 * Returns an array of lines (empties dropped); pure, unit-testable.
 */
export function renderAdSetSettings(as) {
  const t = as?.targeting || {};
  const out = [];

  if (as?.optimizationGoalDisplay || as?.optimizationGoal) {
    out.push(`Optimizing for: ${as.optimizationGoalDisplay || as.optimizationGoal}`);
  }
  if (as?.destinationType) {
    const d = as.destinationType === "ON_AD" ? "Instant Form (in-ad)"
      : as.destinationType === "WEBSITE" ? "Website" : as.destinationType;
    out.push(`Destination: ${d}`);
  }

  const interests = (t.flexibleSpec || [])
    .flatMap((spec) => spec?.interests || [])
    .map((i) => i?.name)
    .filter(Boolean);
  out.push(interests.length
    ? `Detailed interests: ${interests.join(", ")}`
    : "Detailed interests: none (broad / Advantage+ audience)");

  const audLabel = (a) => a?.name || (a?.id ? `audience ${a.id}` : null);
  const inc = (t.customAudiences || []).map(audLabel).filter(Boolean);
  const exc = (t.excludedCustomAudiences || []).map(audLabel).filter(Boolean);
  if (inc.length) out.push(`Custom audiences included: ${inc.join(", ")}`);
  if (exc.length) out.push(`Custom audiences excluded: ${exc.join(", ")}`);

  const platforms = t.publisherPlatforms || [];
  if (!platforms.length) {
    out.push("Placements: Advantage+ (automatic — Meta delivers everywhere it converts)");
  } else {
    const named = { facebook: "Facebook", instagram: "Instagram", messenger: "Messenger", audience_network: "Audience Network" };
    const posOf = { facebook: t.facebookPositions, instagram: t.instagramPositions, messenger: t.messengerPositions, audience_network: t.audienceNetworkPositions };
    const bits = platforms.map((p) => {
      const positions = posOf[p] || [];
      return positions.length ? `${named[p] || p} (${positions.join(", ")})` : (named[p] || p);
    });
    out.push(`Placements: manual — ${bits.join("; ")}`);
  }

  if ((t.locales || []).length) out.push(`Languages: restricted to ${t.locales.length} locale(s)`);

  if (Array.isArray(as?.schedule) && as.schedule.length) {
    out.push(`Ad schedule: custom dayparting (${as.schedule.length} window${as.schedule.length === 1 ? "" : "s"})`);
  }

  if (Array.isArray(as?.attributionSpec) && as.attributionSpec.length) {
    const spec = as.attributionSpec
      .map((s) => `${s.window_days ?? "?"}-day ${String(s.event_type || "").toLowerCase().replace(/_/g, " ")}`.trim())
      .filter(Boolean)
      .join(", ");
    if (spec) out.push(`Attribution: ${spec}`);
  }

  return out;
}

function buildAdSetsSection(adSets, money = makeMoney('USD')) {
  const lines = ["## Ad sets", ""];

  adSets.forEach((as, i) => {
    const asBudgetCents = as.dailyBudget || as.lifetimeBudget || null;
    const asBudgetPeriod = as.dailyBudget ? "daily" : as.lifetimeBudget ? "lifetime" : null;
    const t = as.targeting;
    let targetingLine = "";
    if (t) {
      const genderLabels = { 1: "Male", 2: "Female" };
      const genders = t.genders?.length ? t.genders.map((g) => genderLabels[g] || g).join(", ") : "All";
      const locParts = t.locations?.length
        ? t.locations.map((l) => l.value || l.name || l.key).filter(Boolean)
        : [];
      const locStr = locParts.length ? locParts.join(", ") : "";
      targetingLine = `Targeting: Age ${t.ageMin}-${t.ageMax}, Gender: ${genders}${locStr ? `, Locations: ${locStr}` : ""}`;
    }
    const ins = as.insights;
    const spend = money(ins?.spend);
    const cpr = money(ins?.costPerResult);
    lines.push(
      `### Ad set ${i + 1}: ${as.name}`,
      `ID: ${as.id}`,
      `Status: ${as.status}`,
      asBudgetCents ? `Budget: ${asBudgetPeriod} ${money(asBudgetCents)} (current_budget_cents: ${asBudgetCents})` : "Budget: none on this ad set (campaign-level / CBO)",
      targetingLine,
      ...renderAdSetSettings(as),
      `Spend: ${spend} | Results: ${fmt(ins?.conversions)} | Cost/result: ${cpr}`,
      ""
    );
  });

  return lines.join("\n").trim();
}

function buildAdsSection(ads, money = makeMoney('USD')) {
  const lines = [
    "## Ads (creative format, full copy, full-size media, performance, quality)",
    "Use creative format, complete ad copy, and image/video URLs for creative analysis.",
    "",
  ];

  ads.forEach((ad, i) => {
    const c = ad.creative;
    const ins = ad.insights;
    const q = ad.qualityRankings;
    const spend = money(ins?.spend);
    const cpr = money(ins?.costPerResult);

    lines.push(`### Ad ${i + 1}: ${ad.name}`, `ID: ${ad.id}`, `Ad set: ${ad.adsetName || ad.adsetId || "—"}`, `Status: ${ad.status}`);

    if (c) {
      // Creative format for AI (single image, video, carousel, link)
      const formatParts = [];
      if (c.videoId) formatParts.push("Video");
      if (c.assetFeedSpec) formatParts.push("Carousel/Dynamic");
      if (c.imageUrl && !c.videoId) formatParts.push("Image");
      if (c.linkUrl && formatParts.length === 0) formatParts.push("Link");
      if (formatParts.length) lines.push(`Creative format: ${formatParts.join(", ")}`);
      if (formatParts.length === 0 && (c.imageUrl || c.thumbnailUrl)) lines.push("Creative format: Image");

      // Complete ad copy (all text in one place)
      lines.push("Complete ad copy:");
      if (c.name) lines.push(`  Name: ${c.name}`);
      if (c.title) lines.push(`  Title: ${c.title}`);
      if (c.headline) lines.push(`  Headline: ${c.headline}`);
      if (c.body) lines.push(`  Body: ${c.body}`);
      if (c.description) lines.push(`  Description: ${c.description}`);
      if (c.linkUrl) lines.push(`  Link URL: ${c.linkUrl}`);
      if (c.callToActionDisplay || c.callToAction) lines.push(`  CTA: ${c.callToActionDisplay || c.callToAction}`);
      if (!c.name && !c.title && !c.headline && !c.body && !c.description && !c.linkUrl && !c.callToActionDisplay && !c.callToAction) lines.push("  (none)");

      // Full-size images and video (URLs for reference)
      lines.push("Media (full-size / reference URLs):");
      if (c.imageUrl) lines.push(`  Primary image (full): ${c.imageUrl}`);
      if (c.videoId) {
        lines.push(`  Video ID: ${c.videoId}`);
        if (c.thumbnailUrl) lines.push(`  Video thumbnail: ${c.thumbnailUrl}`);
      } else if (c.thumbnailUrl && c.thumbnailUrl !== c.imageUrl) {
        lines.push(`  Thumbnail: ${c.thumbnailUrl}`);
      }
      if (!c.imageUrl && !c.videoId && !c.thumbnailUrl) lines.push("  (none)");
    }

    lines.push(
      `Performance: Spend ${spend} | Impressions: ${fmt(ins?.impressions)} | Reach: ${fmt(ins?.reach)} | Clicks: ${fmt(ins?.clicks)} | Results: ${fmt(ins?.conversions)} | Cost/result: ${cpr} | CTR: ${ins?.ctr != null ? `${Number(ins.ctr).toFixed(2)}%` : "—"}`
    );
    if (ins?.videoViews) lines.push(`Video views: ${ins.videoViews}`);

    if (q?.interpretation && (q.interpretation.quality || q.interpretation.engagementRate || q.interpretation.conversionRate)) {
      const parts = [];
      if (q.interpretation.quality) parts.push(`Quality: ${q.interpretation.quality}`);
      if (q.interpretation.engagementRate) parts.push(`Engagement rate: ${q.interpretation.engagementRate}`);
      if (q.interpretation.conversionRate) parts.push(`Conversion rate: ${q.interpretation.conversionRate}`);
      if (parts.length) lines.push(`Creative quality (vs. other ads): ${parts.join("; ")}`);
    }

    lines.push("");
  });

  return lines.join("\n").trim();
}
