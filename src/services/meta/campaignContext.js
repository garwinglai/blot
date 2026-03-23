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
import { getCampaign } from "./campaigns";
import { getAdSets } from "./adsets";
import { getAdsByCampaign } from "./ads";
import {
  getInsightsByDemographics,
  getInsightsByCountry,
  getInsightsByRegion,
  getInsightsByPlacement,
  getInsightsByDevice,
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

    const summary = buildFullContextSummary(campaign, adSets || [], ads || [], {
      demographics: demographicsRes?.data || [],
      geographic: {
        country: countryRes?.data || [],
        region: regionRes?.data || [],
      },
      placement: placementRes?.data || [],
      device: deviceRes?.data || [],
    });
    return { summary };
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return { summary: "", error: errMsg, status: errStatus };
  }
}

const fmt = (n) => (n == null || n === "" ? "—" : String(n));

/** Extract results (conversions/leads) from insights actions for breakdown rows. */
function extractResultsFromActions(actions) {
  if (!actions || !Array.isArray(actions)) return 0;
  const priorityTypes = [
    ["purchase", "omni_purchase"],
    ["lead", "complete_registration"],
    ["link_click", "landing_page_view"],
  ];
  for (const types of priorityTypes) {
    const count = actions
      .filter((a) => types.some((t) => a.action_type === t || (a.action_type && a.action_type.includes(t))))
      .reduce((sum, a) => sum + parseInt(a.value || 0, 10), 0);
    if (count > 0) return count;
  }
  return 0;
}

/** Extract cost per result (cents) from cost_per_action_type for breakdown rows. */
function extractCostPerResultFromCPA(costPerActionType) {
  if (!costPerActionType || !Array.isArray(costPerActionType)) return null;
  const priority = ["purchase", "lead", "complete_registration"];
  for (const type of priority) {
    const action = costPerActionType.find((a) => a.action_type && a.action_type.includes(type));
    if (action) return Math.round(parseFloat(action.value || 0) * 100);
  }
  if (costPerActionType.length > 0 && costPerActionType[0].value)
    return Math.round(parseFloat(costPerActionType[0].value) * 100);
  return null;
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
  } = breakdowns;
  const { country: countryRows = [], region: regionRows = [] } = geographic;
  const parts = [];

  if (campaign) {
    parts.push(buildCampaignSection(campaign));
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
  const lines = [
    "## Geographic performance report (user location)",
    "Use this to see where users are (country and region/state/province), who converts best by location, and efficiency by geography.",
    "",
  ];
  if (countryRows.length) {
    lines.push("### By country", "");
    countryRows.forEach((row) => {
      const country = row.country ?? row.raw?.country ?? "—";
      const actions = row.actions ?? row.raw?.actions ?? [];
      const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
      const results = extractResultsFromActions(actions);
      const cpr = extractCostPerResultFromCPA(cpa);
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
      const actions = row.actions ?? row.raw?.actions ?? [];
      const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
      const results = extractResultsFromActions(actions);
      const cpr = extractCostPerResultFromCPA(cpa);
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
  const lines = [
    "## Campaign performance by placement (platform + position)",
    "e.g. Facebook Feed, Instagram Stories, Audience Network.",
    "",
  ];
  rows.forEach((row) => {
    const platform = row.publisherPlatform ?? row.raw?.publisher_platform ?? "—";
    const position = row.platformPosition ?? row.raw?.platform_position ?? "—";
    const actions = row.actions ?? row.raw?.actions ?? [];
    const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
    const results = extractResultsFromActions(actions);
    const cpr = extractCostPerResultFromCPA(cpa);
    const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
    const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
    lines.push(
      `- ${platform} | ${position}: Spend ${spend} | Results: ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Clicks: ${fmt(row.clicks)} | CTR: ${row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—"}`
    );
  });
  return lines.join("\n");
}

function buildDeviceSection(rows) {
  const lines = ["## Campaign performance by device", ""];
  rows.forEach((row) => {
    const deviceName = row.devicePlatform ?? row.raw?.device_platform ?? "—";
    const actions = row.actions ?? row.raw?.actions ?? [];
    const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
    const results = extractResultsFromActions(actions);
    const cpr = extractCostPerResultFromCPA(cpa);
    const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
    const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
    lines.push(
      `- ${deviceName}: Spend ${spend} | Results: ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Clicks: ${fmt(row.clicks)}`
    );
  });
  return lines.join("\n");
}

function buildDemographicsSection(rows) {
  const lines = [
    "## Campaign performance by demographics (age, gender)",
    "Use this to see who converts best (results/leads) and impression efficiency (CTR) by segment.",
    "",
  ];
  rows.forEach((row) => {
    const age = row.age ?? row.raw?.age ?? "—";
    const gender = row.gender ?? row.raw?.gender ?? "—";
    const actions = row.actions ?? row.raw?.actions ?? [];
    const cpa = row.costPerActionType ?? row.raw?.cost_per_action_type ?? [];
    const results = extractResultsFromActions(actions);
    const cpr = extractCostPerResultFromCPA(cpa);
    const spend = row.spend != null ? `$${(row.spend / 100).toFixed(2)}` : "—";
    const cprStr = cpr != null ? `$${(cpr / 100).toFixed(2)}` : "—";
    const ctrStr = row.ctr != null ? `${Number(row.ctr).toFixed(2)}%` : "—";
    lines.push(
      `- ${age}, ${gender}: Spend ${spend} | Results (conversions/leads): ${results} | Cost/result: ${cprStr} | Impressions: ${fmt(row.impressions)} | Reach: ${fmt(row.reach)} | Clicks: ${fmt(row.clicks)} | CTR: ${ctrStr}`
    );
  });
  return lines.join("\n");
}

function buildCampaignSection(campaign) {
  const { name, id, objective, status, effectiveStatus, insights, hasIssues, issuesInfo } = campaign;

  const lines = [
    "## Campaign",
    `Name: ${name}`,
    `ID: ${id}`,
    `Objective: ${objective || "—"}`,
    `Status: ${status} (effective: ${effectiveStatus || "—"})`,
    hasIssues && issuesInfo?.length ? `Delivery issues: ${issuesInfo.map((i) => i.error_summary || i.error_message).filter(Boolean).join("; ") || "Yes"}` : null,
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

function buildAdSetsSection(adSets) {
  const lines = ["## Ad sets", ""];

  adSets.forEach((as, i) => {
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
      targetingLine,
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
