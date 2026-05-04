/**
 * POST /api/plans/:id/approve — Approve a campaign plan.
 * Transitions status: draft → approved.
 * Generates text creatives and triggers visual ad rendering.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runCreativeBatchForPlan } from "@/lib/ads/creative/runCreativeBatchForPlan";
import { buildBrandKit } from "@/lib/brand";

export const maxDuration = 300;

// Default angles seeded per ad set on approve. Three is the default
// `test_structure.angles_planned` for v5 prospecting; user-uploaded assets
// get assigned to these angles in the Creatives step.
const DEFAULT_ANGLE_IDS = ["benefit", "promo", "social_proof"];

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, status, plan_data, conversation_id, campaign_entity_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // Idempotent: re-approving an already-approved plan is allowed and used
    // by CreativesTab as the "regenerate angles" action when the previous
    // approve produced zero experiments. We only block from invalid states
    // (e.g. pushed/archived) and skip the status update if already approved.
    const isReapprove = existing.status === "approved";
    if (!isReapprove && existing.status !== "draft") {
      return NextResponse.json(
        { error: `Plan cannot be approved from status "${existing.status}"` },
        { status: 400 }
      );
    }

    let plan = existing;
    if (!isReapprove) {
      // 1. Approve the plan
      const { data: updated, error: updateErr } = await supabase
        .from("campaign_plans")
        .update({ status: "approved", updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user.id)
        .select("*")
        .single();

      if (updateErr) {
        return NextResponse.json({ error: "Failed to approve plan" }, { status: 500 });
      }
      plan = updated;

      // Sync campaign entity status
      if (existing.campaign_entity_id) {
        await supabase
          .from("campaigns")
          .update({ status: "approved" })
          .eq("id", existing.campaign_entity_id);
      }
    }

    // Skip creative generation if angles already exist (re-approve case
    // where previous run partially succeeded).
    const { data: existingExperiments = [] } = await supabase
      .from("creative_experiments")
      .select("id, angle_id")
      .eq("plan_id", id);
    if (existingExperiments.length >= DEFAULT_ANGLE_IDS.length) {
      return NextResponse.json({
        success: true, plan, experiments: existingExperiments, creative_errors: [],
      });
    }

    // 2. Generate text creatives — one experiment per default angle.
    // No AI image rendering: user-uploaded assets become the ads in the
    // Creatives step (see CreativesTab). Angles are shared across ad sets;
    // ad-set scoping happens at generated_ads.metadata.ad_set_id_local time.
    //
    // Run the angle generations in parallel — each is an independent LLM
    // call (~3–8s). Sequential burned 10–25s of approve latency before the
    // Creatives step loaded.
    const experiments = [...existingExperiments];
    const existingAngleIds = new Set(existingExperiments.map((e) => e.angle_id));
    const missingAngles = DEFAULT_ANGLE_IDS.filter((a) => !existingAngleIds.has(a));
    const creativeErrors = [];
    try {
      const brandKit = await buildBrandKit(supabase, user.id);
      const results = await Promise.all(
        missingAngles.map(async (angleId) => {
          try {
            const result = await runCreativeBatchForPlan({
              supabase, userId: user.id, planId: id, brandKit, forcedAngle: angleId,
            });
            return { ok: true, angleId, result };
          } catch (perAngleErr) {
            console.error(`[plans/approve] angle "${angleId}" failed:`, perAngleErr.message);
            return { ok: false, angleId, error: perAngleErr.message };
          }
        }),
      );
      for (const r of results) {
        if (r.ok && r.result) experiments.push(r.result);
        else if (!r.ok) creativeErrors.push({ angle: r.angleId, message: r.error });
      }
    } catch (creativeErr) {
      console.error("[plans/approve] Creative generation failed:", creativeErr);
      creativeErrors.push({ angle: null, message: creativeErr.message });
    }

    if (experiments.length === 0) {
      return NextResponse.json({
        error: "Approved, but failed to generate any creatives. Try Push to Meta again — Blot will retry.",
        plan,
        creative_errors: creativeErrors,
      }, { status: 200 });
    }

    return NextResponse.json({
      success: true,
      plan,
      experiments,
      creative_errors: creativeErrors,
    });
  } catch (err) {
    console.error("[plans/approve]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
