/**
 * GET /api/campaigns/[id]/benchmarks?objective=Lead+Generation&dailyBudgetCents=2000
 *
 * Resolves benchmarks for the campaign overview "Vs industry" panel using the
 * three-layer cascade: platform_benchmarks (Blot users) > industry × objective
 * (sourced 2025/2026 third-party) > pooled industry > cross-industry medians.
 *
 * Returns playbook-compatible shape so PerformanceMetrics.buildBenchmarks can
 * consume it without changes, plus metadata for source attribution.
 *
 * The id param is the Meta campaign ID; we don't actually need to hit Meta —
 * the client passes the objective and daily budget the user already has loaded,
 * and we resolve the rest from the user's brand kit + business profile.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { resolveBenchmarks } from "@/lib/ads/business/resolveBenchmarks";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";

// Map Meta display labels (what the campaign object carries) to internal Blot
// objective constants used throughout the benchmark cascade.
const OBJECTIVE_TO_BLOT = {
  Sales: "SALES",
  Leads: "LEADS",
  "App promotion": "APP",
  // Legacy spellings still stored on older rows.
  "Lead Generation": "LEADS",
  Conversions: "SALES",
  Traffic: "TRAFFIC",
  Awareness: "AWARENESS",
  Engagement: "ENGAGEMENT",
  "App Promotion": "APP",
};

export async function GET(request, { params }) {
  const { id: metaCampaignId } = await params;
  const { user, supabase, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  const url = new URL(request.url);
  const objectiveLabel = url.searchParams.get("objective") || "";
  const blotObjective = OBJECTIVE_TO_BLOT[objectiveLabel] || null;
  const dailyBudgetCentsRaw = url.searchParams.get("dailyBudgetCents");
  const dailyBudgetCents = dailyBudgetCentsRaw ? parseInt(dailyBudgetCentsRaw, 10) : null;

  // Brand kit / business profile drive industry + AOV bracket.
  // AOV lives on business_economics now.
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
  const aovCents = economics?.aov_cents_override || economics?.aov_cents || null;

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

  // Admin client — platform_benchmarks reads cross-user data, RLS-protected
  // for individual users but readable for any authenticated user.
  const admin = createAdminClient();

  let resolved;
  try {
    resolved = await resolveBenchmarks({
      supabase: admin,
      adPlatform: "meta",
      industry,
      aovCents,
      dailyBudgetCents,
      objective: blotObjective,
    });
  } catch (err) {
    console.error("[campaign-benchmarks] resolveBenchmarks failed:", err.message);
    return NextResponse.json({ error: "Failed to resolve benchmarks" }, { status: 500 });
  }

  // Adapt resolveBenchmarks shape → playbook shape that buildBenchmarks expects.
  // resolveBenchmarks now exposes per-objective fields (cpcCents, cplCents,
  // cppCents) so we map directly without overloading cpaCents.
  const benchmarks = {
    ctr_pct: resolved.ctrPct ?? null,
    cvr_pct: resolved.cvrPct ?? null,
    cpc_cents: resolved.cpcCents ?? null,
    cpa_cents: resolved.cppCents ?? resolved.cpaCents ?? null,
    cpl_cents: resolved.cplCents ?? null,
    cpm_cents: resolved.cpmCents ?? null,
    roas: resolved.roas ?? null,
    frequency: resolved.frequency ?? null,
  };

  return NextResponse.json({
    benchmarks,
    meta: {
      source: resolved.source, // "blot_platform" | "blot_platform_relaxed" | "industry_objective" | "industry_external" | "industry_cross_industry"
      confidence: resolved.confidence, // "high" | "moderate" | "low"
      campaignCount: resolved.campaignCount ?? null,
      industry,
      objective: objectiveLabel,
    },
  });
}
