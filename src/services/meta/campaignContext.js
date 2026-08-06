/**
 * Campaign context for the AI (campaign chat)
 *
 * Fetches campaign, ad sets, and ads (with creatives/copy and assets) on the server
 * at message-send time so the model can answer questions about campaign, ad sets,
 * ads, copy, and assets. Single source of truth; no client/server drift.
 *
 * Used only by the chat stream route when conversation.metadata.campaign_id is set.
 */

import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getAdAccountSpendingStatus } from "./campaigns/read";
import { buildAccountSpendBlock } from "@/services/analysis/campaignContextFormatters";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { getCampaign } from "./campaigns";
import { getAdSets } from "./adsets";
import { getAdsByCampaign } from "./ads";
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
      accountSpend,
    ] = await Promise.all([
      getCampaign(token, campaignId, { datePreset }),
      getAdSets(token, campaignId, { datePreset, includeInsights: true }),
      getAdsByCampaign(token, campaignId, { datePreset, includeInsights: true }),
      getInsightsByDemographics(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByCountry(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByRegion(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByPlacement(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByDevice(token, campaignId, { datePreset }).catch(() => ({ data: [] })),
      // Account-wide spend cap — the limit that throttles every campaign when hit.
      // Injected so chat answers "what's my spend cap?" from data, not a tool call.
      integration.ad_account_id
        ? getAdAccountSpendingStatus(token, integration.ad_account_id).catch(() => null)
        : Promise.resolve(null),
    ]);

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
 * Fetch + render JUST the breakdown sections (demographics, geo, placement, device) for a campaign.
 * Shared so the runBlot context builder (assembleCampaignContext) can include placement/geo/device
 * data when analyzing — without it, a campaign you're VIEWING (vs one you pinned via a card) had no
 * breakdowns and Blot would say "I don't have placement data." Returns "" if nothing loads.
 */
export async function buildBreakdownSections(accessToken, campaignId, options = {}) {
  if (!accessToken || !campaignId) return "";
  const datePreset = options.datePreset || "maximum";
  try {
    const [demoRes, countryRes, regionRes, placementRes, deviceRes] = await Promise.all([
      getInsightsByDemographics(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByCountry(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByRegion(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByPlacement(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
      getInsightsByDevice(accessToken, campaignId, { datePreset }).catch(() => ({ data: [] })),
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
    if (demo.length) parts.push(buildDemographicsSection(demo));
    if (country.length || region.length) parts.push(buildGeographicReport(country, region));
    if (placement.length) parts.push(buildPlacementSection(placement));
    if (device.length) parts.push(buildDeviceSection(device));
    return parts.join("\n\n");
  } catch (err) {
    console.error("[buildBreakdownSections] Failed:", err.message);
    return "";
  }
}

const fmt = (n) => (n == null || n === "" ? "—" : String(n));

// Result action_types grouped into TIERS by priority (purchase > lead > registration > click > view).
// Two bugs this fixes:
//  1) Double-counting: Meta reports the same conversion under several aliases within a tier (e.g.
//     "lead" and "onsite_conversion.lead_grouped"). The old code SUMMED everything matching a
//     substring (`.includes("lead")`), inflating results ~5x. We take the FIRST alias present
//     (exact match via extractActionValue), never summed.
//  2) Metric mixing: the old per-row fallback let one placement count leads and another count
//     link-clicks, all under a "Cost/Lead" label — so a cheap-click placement looked like a $0.05
//     lead. We resolve ONE tier for the whole breakdown (the campaign's actual result) and count
//     THAT for every row, so a placement that spent but produced no leads shows 0.
const RESULT_TIERS = [
  { noun: "purchases", types: [ACTION_TYPES.PURCHASE, ACTION_TYPES.OMNI_PURCHASE] },
  { noun: "leads", types: [ACTION_TYPES.LEAD, ACTION_TYPES.ONSITE_LEAD_GROUPED, ACTION_TYPES.OFFSITE_PIXEL_LEAD] },
  { noun: "registrations", types: [ACTION_TYPES.COMPLETE_REGISTRATION] },
  { noun: "link clicks", types: [ACTION_TYPES.LINK_CLICK] },
  { noun: "landing page views", types: [ACTION_TYPES.LANDING_PAGE_VIEW] },
];

const rowActions = (row) => row.actions ?? row.raw?.actions ?? [];

/** Highest-priority result tier present in ANY row — the breakdown's shared result metric. */
function resolveResultTier(rows = []) {
  for (const tier of RESULT_TIERS) {
    for (const row of rows) {
      for (const type of tier.types) {
        if (extractActionValue(rowActions(row), type) > 0) return tier;
      }
    }
  }
  return null;
}

/** One-line note telling the model exactly what "Results" means for this breakdown, and that 0 is real. */
const resultsNote = (tier) =>
  `Results below = ${tier ? tier.noun : "the campaign's primary result"} — the SAME metric on every row. A row with spend but 0 produced none of them (it did not convert; don't read its clicks as conversions).`;

/**
 * { results, costPerResultCents } for a row within a FIXED tier (so every row in a breakdown uses
 * the same metric). Picks the first alias present (never summed); cost anchored to that alias,
 * falling back to spend ÷ results so the row reconciles. Returns 0 when the row has none of the tier.
 */
function extractRowResult(row, tier) {
  const actions = rowActions(row);
  const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
  const spendCents = typeof row.spend === "number" ? row.spend : null;
  for (const type of (tier ? tier.types : RESULT_TIERS.flatMap((t) => t.types))) {
    const results = extractActionValue(actions, type);
    if (results > 0) {
      const c = (cpa || []).find((x) => x.action_type === type);
      const metaCost = c && c.value != null ? Math.round(parseFloat(c.value) * 100) : null;
      const cost = metaCost ?? (spendCents != null ? Math.round(spendCents / results) : null);
      return { results, costPerResultCents: cost };
    }
  }
  return { results: 0, costPerResultCents: null };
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
  } = breakdowns;
  const { country: countryRows = [], region: regionRows = [] } = geographic;
  const parts = [];

  if (campaign) {
    parts.push(buildCampaignSection(campaign, adSets || []));
  }
  if (accountSpend) {
    parts.push(buildAccountSpendBlock(accountSpend, "### Account spending limit (account-wide — caps EVERY campaign, not just this one)"));
  }

  if (demographics.length) {
    parts.push(buildDemographicsSection(demographics));
  }

  if (countryRows.length || regionRows.length) {
    parts.push(buildGeographicReport(countryRows, regionRows));
  }

  if (placement.length) {
    parts.push(buildPlacementSection(placement));
  }

  if (device.length) {
    parts.push(buildDeviceSection(device));
  }

  if (adSets?.length) {
    parts.push(buildAdSetsSection(adSets));
  }

  if (ads?.length) {
    parts.push(buildAdsSection(ads));
  }

  return parts.join("\n\n");
}

/** Single geographic performance report: country + region (state/province) for AI geo analysis. */
function buildGeographicReport(countryRows, regionRows) {
  const tier = resolveResultTier([...(countryRows || []), ...(regionRows || [])]);
  const lines = [
    "## Geographic performance report (user location)",
    "Use this to see where users are (country and region/state/province), who converts best by location, and efficiency by geography.",
    resultsNote(tier),
    "",
  ];
  if (countryRows.length) {
    lines.push("### By country", "");
    countryRows.forEach((row) => {
      const country = row.country ?? row.raw?.country ?? "—";
      const { results, costPerResultCents: cpr } = extractRowResult(row, tier);
      const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
      const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
      const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
      lines.push(
        `- ${country}: Spend ${spend} | Results: ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr}`
      );
    });
    lines.push("");
  }
  if (regionRows.length) {
    lines.push("### By region (state / province)", "");
    regionRows.forEach((row) => {
      const region = row.region ?? row.raw?.region ?? "—";
      const { results, costPerResultCents: cpr } = extractRowResult(row, tier);
      const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
      const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
      const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
      lines.push(
        `- ${region}: Spend ${spend} | Results: ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr}`
      );
    });
  }
  return lines.join("\n");
}

function buildPlacementSection(rows) {
  const tier = resolveResultTier(rows);
  const lines = [
    "## Campaign performance by placement (platform + position)",
    "e.g. Facebook Feed, Instagram Stories, Audience Network.",
    resultsNote(tier),
    "",
  ];
  rows.forEach((row) => {
    const platform = row.publisherPlatform ?? row.raw?.publisher_platform ?? "—";
    const position = row.platformPosition ?? row.raw?.platform_position ?? "—";
    const { results, costPerResultCents: cpr } = extractRowResult(row, tier);
    const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
    const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
    lines.push(
      `- ${platform} | ${position}: Spend ${spend} | Results: ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Clicks: ${fmt(row.clicks)} | CTR: ${row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—"}`
    );
  });
  return lines.join("\n");
}

function buildDeviceSection(rows) {
  const tier = resolveResultTier(rows);
  const lines = ["## Campaign performance by device", resultsNote(tier), ""];
  rows.forEach((row) => {
    const deviceName = row.devicePlatform ?? row.raw?.device_platform ?? "—";
    const { results, costPerResultCents: cpr } = extractRowResult(row, tier);
    const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
    const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
    lines.push(
      `- ${deviceName}: Spend ${spend} | Results: ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Clicks: ${fmt(row.clicks)}`
    );
  });
  return lines.join("\n");
}

function buildDemographicsSection(rows) {
  const tier = resolveResultTier(rows);
  const lines = [
    "## Campaign performance by demographics (age, gender)",
    "Use this to see who converts best (results/leads) and impression efficiency (CTR) by segment.",
    resultsNote(tier),
    "",
  ];
  rows.forEach((row) => {
    const age = row.age ?? row.raw?.age ?? "—";
    const gender = row.gender ?? row.raw?.gender ?? "—";
    const { results, costPerResultCents: cpr } = extractRowResult(row, tier);
    const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
    const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
    const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
    lines.push(
      `- ${age}, ${gender}: Spend ${spend} | Results (conversions/leads): ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr}`
    );
  });
  return lines.join("\n");
}

function buildCampaignSection(campaign, adSets = []) {
  const { name, id, objective, status, effectiveStatus, insights, hasIssues, issuesInfo, dailyBudget, lifetimeBudget } = campaign;
  const money = (c) => (c != null ? `$${(c / 100).toFixed(2)}` : "—");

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
    const spend = insights.spend != null ? `$${(insights.spend / 100).toFixed(2)}` : "—";
    const cpr = insights.costPerResult != null ? `$${(insights.costPerResult / 100).toFixed(2)}` : "—";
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

function buildAdSetsSection(adSets) {
  const lines = ["## Ad sets", ""];
  const money = (c) => (c != null ? `$${(c / 100).toFixed(2)}` : "—");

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
    const spend = ins?.spend != null ? `$${(ins.spend / 100).toFixed(2)}` : "—";
    const cpr = ins?.costPerResult != null ? `$${(ins.costPerResult / 100).toFixed(2)}` : "—";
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

function buildAdsSection(ads) {
  const lines = [
    "## Ads (creative format, full copy, full-size media, performance, quality)",
    "Use creative format, complete ad copy, and image/video URLs for creative analysis.",
    "",
  ];

  ads.forEach((ad, i) => {
    const c = ad.creative;
    const ins = ad.insights;
    const q = ad.qualityRankings;
    const spend = ins?.spend != null ? `$${(ins.spend / 100).toFixed(2)}` : "—";
    const cpr = ins?.costPerResult != null ? `$${(ins.costPerResult / 100).toFixed(2)}` : "—";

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
