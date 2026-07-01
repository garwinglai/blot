/**
 * Meta Insights API
 * GET /api/ads/meta/insights - Get insights with breakdowns
 *
 * Query params:
 * - objectId: Campaign, AdSet, Ad, or AdAccount ID (required)
 * - breakdowns: Comma-separated breakdowns (e.g., "age,gender")
 * - datePreset: Date range preset (e.g., "last_30d", "last_7d")
 * - timeIncrement: "1" (daily), "7" (weekly), "monthly"
 * - level: "campaign", "adset", "ad" (for aggregation)
 *
 * Breakdown options:
 * - Demographics: age, gender
 * - Geographic: country, region
 * - Delivery: publisher_platform, platform_position, device_platform
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { readDateOptions } from "@/lib/utils/metaDateRange";
import {
  getInsightsWithBreakdowns,
  getInsightsByDemographics,
  getInsightsByCountry,
  getInsightsByPlacement,
  getInsightsByDevice,
  getDailyInsights,
  getAccountInsights,
  DATE_PRESETS,
} from "@/services/meta";

export async function GET(request) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(request.url);
  const objectId = searchParams.get("objectId") || integration.ad_account_id;
  const breakdowns = searchParams.get("breakdowns");
  const timeIncrement = searchParams.get("timeIncrement");
  const level = searchParams.get("level");
  const preset = searchParams.get("preset"); // Shortcut for common queries

  // Custom range (since/until) wins; otherwise a preset, defaulting to all-time.
  const dateOptions = readDateOptions(searchParams);
  const datePreset = dateOptions.datePreset || DATE_PRESETS.MAXIMUM;

  try {
    let insights;
    const baseOptions = dateOptions.timeRange ? { timeRange: dateOptions.timeRange } : { datePreset };

    // Handle preset shortcuts
    if (preset) {
      switch (preset) {
        case "demographics":
          insights = await getInsightsByDemographics(
            integration.access_token,
            objectId,
            baseOptions
          );
          break;
        case "country":
          insights = await getInsightsByCountry(
            integration.access_token,
            objectId,
            baseOptions
          );
          break;
        case "placement":
          insights = await getInsightsByPlacement(
            integration.access_token,
            objectId,
            baseOptions
          );
          break;
        case "device":
          insights = await getInsightsByDevice(
            integration.access_token,
            objectId,
            baseOptions
          );
          break;
        case "daily":
          insights = await getDailyInsights(
            integration.access_token,
            objectId,
            baseOptions
          );
          break;
        case "account":
          insights = await getAccountInsights(
            integration.access_token,
            integration.ad_account_id,
            baseOptions
          );
          break;
        default:
          return NextResponse.json(
            { error: `Unknown preset: ${preset}` },
            { status: 400 }
          );
      }
    } else {
      // Custom query with options
      const options = { ...baseOptions };

      if (breakdowns) {
        options.breakdowns = breakdowns.split(",").map((b) => b.trim());
      }

      if (timeIncrement) {
        options.timeIncrement =
          timeIncrement === "monthly" ? "monthly" : parseInt(timeIncrement, 10);
      }

      if (level) {
        options.level = level;
      }

      insights = await getInsightsWithBreakdowns(
        integration.access_token,
        objectId,
        options
      );
    }

    return NextResponse.json({
      insights: insights.data,
      paging: insights.paging,
      summary: insights.summary,
      objectId,
      datePreset,
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
