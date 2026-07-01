/**
 * GET /api/campaigns/analysis/[id] — one past analysis's READ, for the report's history dropdown.
 * [id] is a campaign_health_scores row id; only the owner can fetch it. Returns the same read
 * shape the health route builds (compositeHealth + signals) so ReportTab's deriveView renders it
 * unchanged. The moves column stays on the live worklist — this endpoint is the read only.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data, error } = await supabase
      .from("campaign_health_scores")
      .select("id, computed_at, composite_health, break_even_signal, benchmark_signal, trajectory_signal, funnel_signal, segment_signal, creative_signal")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Analysis not found" }, { status: 404 });

    return NextResponse.json({
      analysis: {
        compositeHealth: data.composite_health || "unknown",
        computed_at: data.computed_at,
        signals: {
          break_even: data.break_even_signal,
          benchmark: data.benchmark_signal,
          trajectory: data.trajectory_signal,
          funnel: data.funnel_signal,
          segment: data.segment_signal,
          creative: data.creative_signal,
        },
      },
    });
  } catch (err) {
    console.error("[campaigns/analysis] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch analysis" }, { status: 500 });
  }
}
