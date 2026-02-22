/**
 * POST /api/campaign-drafts/submit
 * Phase 7: Submit draft for "Save as Draft" or "Go Live".
 * Persists submitted_at + submit_mode to draft metadata. Meta publish TBD.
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
    const { draft_id, experiment_id, mode } = body;

    if (!draft_id || typeof draft_id !== "string") {
      return NextResponse.json({ error: "draft_id required" }, { status: 400 });
    }

    if (mode && !["draft", "live"].includes(mode)) {
      return NextResponse.json({ error: "mode must be 'draft' or 'live'" }, { status: 400 });
    }

    const resolvedMode = mode || "draft";

    const { data: draft, error: fetchErr } = await supabase
      .from("campaign_drafts")
      .select("id, user_id, metadata")
      .eq("id", draft_id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !draft) {
      return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    }

    const meta = draft.metadata || {};
    const { error: updateErr } = await supabase
      .from("campaign_drafts")
      .update({
        metadata: {
          ...meta,
          submitted_at: new Date().toISOString(),
          submit_mode: resolvedMode,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", draft_id)
      .eq("user_id", user.id);

    if (updateErr) {
      console.error("[campaign-drafts/submit]", updateErr);
      return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
    }

    const message =
      resolvedMode === "live"
        ? "Go live not yet implemented — draft saved."
        : "Great, approved. Will be saved as draft.";

    return NextResponse.json({
      success: true,
      draft_id,
      experiment_id: experiment_id || null,
      mode: resolvedMode,
      message,
    });
  } catch (err) {
    console.error("[campaign-drafts/submit]", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
