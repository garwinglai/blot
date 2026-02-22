/**
 * POST /api/campaign-drafts/submit
 * Phase D stub — submit draft for "Save as Draft" or "Go Live".
 * Currently a placeholder; no Meta publish yet.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request) {
  try {
    const { user, error: authError } = await getAuthUser();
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

    // Stub: validate draft exists, return success
    // TODO: When live — push to Meta via ads API
    return NextResponse.json({
      success: true,
      draft_id,
      experiment_id: experiment_id || null,
      mode: resolvedMode,
      message:
        resolvedMode === "live"
          ? "Go live not yet implemented — draft saved."
          : "Draft saved.",
    });
  } catch (err) {
    console.error("[campaign-drafts/submit]", err);
    return NextResponse.json(
      { error: err.message || "Internal error" },
      { status: 500 }
    );
  }
}
