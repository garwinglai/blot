/**
 * Campaign Health API Route
 * GET /api/campaigns/health?ids=id1,id2,... — batch fetch health data
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { fetchCampaignHealthData } from "@/services/analysis/fetchCampaignHealthData";

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const idsParam = searchParams.get("ids");
    if (!idsParam) return NextResponse.json({ error: "Missing ?ids param" }, { status: 400 });

    const campaignIds = idsParam.split(",").filter(Boolean);
    if (campaignIds.length === 0) return NextResponse.json({ health: {} });

    const dataMap = await fetchCampaignHealthData(supabase, user.id, campaignIds);

    // Flatten to simpler shape for the frontend
    const health = {};
    for (const [id, data] of Object.entries(dataMap)) {
      health[id] = {
        compositeHealth: data.health?.composite_health || "unknown",
        computed_at: data.health?.computed_at || null,
        signals: data.health ? {
          break_even: data.health.break_even_signal,
          benchmark: data.health.benchmark_signal,
          trajectory: data.health.trajectory_signal,
          funnel: data.health.funnel_signal,
          segment: data.health.segment_signal,
          creative: data.health.creative_signal,
        } : null,
        diagnoses: data.diagnoses,
        actions: data.actions,
        dismissed: data.dismissed,
        evaluations: data.evaluations,
        ledger: data.ledger || [],
        ledgerDismissed: data.ledgerDismissed || [],
        completed: data.completed || [],
        ledgerCompleted: data.ledgerCompleted || [],
        analysisHistory: data.analysisHistory || [],
        morningChecks: data.morningChecks || [],
      };
    }

    return NextResponse.json({ health });
  } catch (err) {
    console.error("[campaigns/health] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch health data" }, { status: 500 });
  }
}
