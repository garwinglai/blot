/**
 * GET /api/benchmarks/resolve
 *
 * Generic benchmark resolution endpoint. Used by the intake budget simulator
 * (and future intake-time consumers) to look up cascade-resolved benchmarks
 * before a plan exists. Reads the user's industry/AOV from their brand kit
 * server-side so callers don't have to plumb that through.
 *
 * Query params:
 *   - objective: Meta display label ("Lead Generation", "Conversions", ...)
 *                OR Blot internal constant ("LEADS", "SALES", ...)
 *   - dailyBudgetCents: optional, used to refine the budget bracket
 *   - aovCents: optional override (defaults to business_profiles.aov_cents_override)
 *   - productId: optional, enables L1 (this-product) lookup
 *   - audienceRole: optional ("prospecting" | "retention" | "all"), Phase E §7
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { resolveBenchmarks } from "@/lib/ads/business/resolveBenchmarks";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";

const OBJECTIVE_TO_BLOT = {
  // Meta display labels (current Ads Manager wording + legacy spellings)
  Sales: "SALES",
  Leads: "LEADS",
  "App promotion": "APP",
  "Lead Generation": "LEADS",
  Conversions: "SALES",
  Traffic: "TRAFFIC",
  Awareness: "AWARENESS",
  Engagement: "ENGAGEMENT",
  "App Promotion": "APP",
  // Meta OUTCOME_ constants
  OUTCOME_LEADS: "LEADS",
  OUTCOME_SALES: "SALES",
  OUTCOME_TRAFFIC: "TRAFFIC",
  OUTCOME_AWARENESS: "AWARENESS",
  OUTCOME_ENGAGEMENT: "ENGAGEMENT",
  OUTCOME_APP_PROMOTION: "APP",
  // Already-internal
  LEADS: "LEADS",
  SALES: "SALES",
  TRAFFIC: "TRAFFIC",
  AWARENESS: "AWARENESS",
  ENGAGEMENT: "ENGAGEMENT",
  APP: "APP",
};

export async function GET(request) {
  const { user, supabase, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const objectiveLabel = url.searchParams.get("objective") || "";
  const blotObjective = OBJECTIVE_TO_BLOT[objectiveLabel] || null;
  const dailyBudgetCentsRaw = url.searchParams.get("dailyBudgetCents");
  const dailyBudgetCents = dailyBudgetCentsRaw ? parseInt(dailyBudgetCentsRaw, 10) : null;
  const aovCentsOverride = url.searchParams.get("aovCents")
    ? parseInt(url.searchParams.get("aovCents"), 10)
    : null;
  // Phase E §7 — optional v5 dims, all backward-compatible
  const productId = url.searchParams.get("productId") || null;
  const audienceRole = url.searchParams.get("audienceRole") || null;

  const [{ data: businessProfile }, economics] = await Promise.all([
    supabase
      .from("business_profiles")
      .select("industry")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
    getBusinessEconomics(supabase, user.id),
  ]);

  const industry = businessProfile?.industry || null;
  const aovCents = aovCentsOverride ?? economics?.aov_cents_override ?? economics?.aov_cents ?? null;

  if (!industry || !blotObjective) {
    return NextResponse.json({
      benchmarks: null,
      meta: {
        source: null,
        confidence: null,
        campaignCount: null,
        industry,
        objective: objectiveLabel,
        reason: !industry ? "industry_not_set" : "unknown_objective",
      },
    });
  }

  const admin = createAdminClient();
  let resolved;
  try {
    resolved = await resolveBenchmarks({
      supabase: admin,
      adPlatform: "meta",
      userId: user.id,
      productId,
      industry,
      aovCents,
      dailyBudgetCents,
      objective: blotObjective,
      audienceRole,
    });
  } catch (err) {
    console.error("[benchmarks-resolve] resolveBenchmarks failed:", err.message);
    return NextResponse.json({ error: "Failed to resolve benchmarks" }, { status: 500 });
  }

  return NextResponse.json({
    benchmarks: {
      cpmCents: resolved.cpmCents ?? null,
      ctrPct: resolved.ctrPct ?? null,
      cvrPct: resolved.cvrPct ?? null,
      cpaCents: resolved.cpaCents ?? null,
      cpcCents: resolved.cpcCents ?? null,
      cplCents: resolved.cplCents ?? null,
      cppCents: resolved.cppCents ?? null,
      roas: resolved.roas ?? null,
      frequency: resolved.frequency ?? null,
      // Phase E v5 funnel-stage rates (master §7)
      lpvRatePct: resolved.lpvRatePct ?? null,
      atcPerLpvPct: resolved.atcPerLpvPct ?? null,
      purchasePerAtcPct: resolved.purchasePerAtcPct ?? null,
    },
    meta: {
      source: resolved.source,
      confidence: resolved.confidence,
      campaignCount: resolved.campaignCount ?? null,
      industry,
      objective: objectiveLabel,
      // Phase E v5 surfacing — layer + dataVolume + attribution
      layer: resolved.layer ?? null,
      layerName: resolved.layerName ?? null,
      dataVolume: resolved.dataVolume ?? null,
      attributionText: resolved.attributionText ?? null,
      audienceRole: resolved.audienceRole ?? audienceRole,
    },
  });
}
