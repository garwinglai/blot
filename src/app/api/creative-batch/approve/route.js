/**
 * POST /api/creative-batch/approve
 * Approve a creative experiment batch (Phase 2).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const experimentId = body.experiment_id;

    if (!experimentId || typeof experimentId !== "string") {
      return NextResponse.json({ error: "experiment_id required" }, { status: 400 });
    }

    const { data: experiment, error: fetchErr } = await supabase
      .from("creative_experiments")
      .select("id, user_id, status")
      .eq("id", experimentId)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !experiment) {
      return NextResponse.json({ error: "Creative experiment not found" }, { status: 404 });
    }

    if (experiment.status !== "proposed") {
      return NextResponse.json(
        { error: `Experiment cannot be approved from status ${experiment.status}` },
        { status: 400 }
      );
    }

    const { error: updateErr } = await supabase
      .from("creative_experiments")
      .update({ status: "approved" })
      .eq("id", experimentId)
      .eq("user_id", user.id);

    if (updateErr) {
      return NextResponse.json({ error: "Failed to approve creative batch" }, { status: 500 });
    }

    return NextResponse.json({ success: true, experiment_id: experimentId });
  } catch (err) {
    console.error("[creative-batch/approve]", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
