/**
 * POST /api/plans/:id/approve-creatives — Approve the chat-built creatives.
 * Transitions status: approved → creatives_approved. Idempotent (re-hits from
 * creatives_approved are a no-op). The Launch Review page becomes available
 * once this succeeds.
 *
 * Bridge: reads creative_cohort_drafts (the chat editor's source of truth)
 * and synthesizes the creative_experiments + generated_ads rows the legacy
 * Meta push pipeline expects. Re-approving wipes prior bridge output and
 * rebuilds — handles "user edited a few hooks then re-approves" cleanly.
 *
 * Gate: every cohort creative must reach "complete" status (all 5 required
 * fields filled) before we'll bridge. The Approve creatives button in the
 * UI is disabled until that's true, but we belt-and-suspenders here too so
 * direct API hits can't skip the readiness check.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { persistBridge } from "@/lib/ads/cohortDraft/bridgeToExperiments";
import { buildAnglesFromExperiments } from "@/lib/ads/plan/v5/buildAnglesFromExperiments";
import { generateAngleTestFraming } from "@/lib/ai/agents/strategist/generateAngleTestFraming";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, status, campaign_entity_id, plan_data")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    if (existing.status === "creatives_approved") {
      return NextResponse.json({ success: true, status: existing.status });
    }
    if (existing.status !== "approved") {
      return NextResponse.json(
        { error: `Creatives cannot be approved from status "${existing.status}".` },
        { status: 400 },
      );
    }

    // Load the cohort draft and verify every ad is complete before bridging.
    const { data: draft } = await supabase
      .from("creative_cohort_drafts")
      .select("creatives")
      .eq("plan_id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];
    if (creatives.length === 0) {
      return NextResponse.json(
        { error: "No creatives drafted yet. Chat with Blot to build at least one ad before approving." },
        { status: 422 },
      );
    }
    const incomplete = creatives.filter((c) => deriveStatus(c) !== "complete");
    if (incomplete.length > 0) {
      return NextResponse.json(
        {
          error: `${incomplete.length} ad(s) still need work. Finish them with Blot in chat before approving creatives.`,
          incomplete_ad_indices: incomplete.map((c) => c.ad_index),
        },
        { status: 422 },
      );
    }

    // Bridge cohort → experiments + generated_ads. Wipes prior rows for this
    // plan so re-approve produces a clean rebuild.
    let bridgeResult;
    try {
      bridgeResult = await persistBridge({
        supabase,
        userId: user.id,
        planId: id,
        creatives,
      });
    } catch (bridgeErr) {
      console.error("[plans/approve-creatives:bridge]", bridgeErr);
      return NextResponse.json(
        { error: `Failed to build Meta rows from cohort: ${bridgeErr.message}` },
        { status: 500 },
      );
    }

    if (bridgeResult.ad_count === 0) {
      return NextResponse.json(
        { error: "Bridge produced no ads — every cohort row must have an asset assigned." },
        { status: 422 },
      );
    }

    // ── v5 angle backfill + per-angle test-framing hypothesis ──
    // Now that the user has finalized creatives, freeze the selected angles
    // into plan_data.test_structure so the plan itself becomes the durable
    // record of what's under test. Generate a one-sentence test-framing
    // hypothesis per angle so future Blot reading the plan can interpret
    // results in the user's intended terms. Push reads this; no work needed
    // there. Failures here are non-fatal — the bridge already succeeded.
    let planDataUpdate = null;
    if (existing.plan_data?.plan_version === "5.0" && existing.plan_data?.test_structure) {
      try {
        console.log("[approve-creatives:backfill] starting v5 angle backfill", {
          plan_id: id,
          cohort_creative_count: creatives.length,
          angles_planned: existing.plan_data?.test_structure?.angles_planned || null,
          prior_angles_under_test: (existing.plan_data?.test_structure?.angles_under_test || []).length,
        });

        const { data: experiments = [] } = await supabase
          .from("creative_experiments")
          .select("id, angle_id, headlines, primary_text, descriptions")
          .eq("plan_id", id)
          .eq("user_id", user.id);
        // generated_ads links to a plan via experiment_id, not plan_id.
        const experimentIds = (experiments || []).map((e) => e.id);
        const { data: generatedAds = [] } = experimentIds.length > 0
          ? await supabase
              .from("generated_ads")
              .select("id, experiment_id")
              .in("experiment_id", experimentIds)
              .eq("user_id", user.id)
          : { data: [] };

        console.log("[approve-creatives:backfill] loaded post-bridge rows");
        console.dir({
          experiment_count: experiments.length,
          experiments: experiments.map((e) => ({
            id: e.id.slice(0, 8),
            angle_id: e.angle_id,
            headline_count: (e.headlines || []).length,
            primary_text_count: (e.primary_text || []).length,
            description_count: (e.descriptions || []).length,
          })),
          generated_ad_count: generatedAds.length,
        }, { depth: null, colors: true });

        const hypothesisByAngle = await generateAngleTestFraming({
          creatives,
          experiments,
          planData: existing.plan_data,
        });

        console.log("[approve-creatives:backfill] LLM test-framing result");
        console.dir(hypothesisByAngle, { depth: null, colors: true });

        planDataUpdate = buildAnglesFromExperiments({
          planData: existing.plan_data,
          experiments,
          generatedAds,
          hypothesisByAngle,
        });

        console.log("[approve-creatives:backfill] final angles_under_test");
        console.dir(
          planDataUpdate.test_structure?.angles_under_test || [],
          { depth: null, colors: true },
        );
      } catch (backfillErr) {
        console.warn("[approve-creatives:backfill] FAILED:", backfillErr.message);
        planDataUpdate = null;
      }
    }

    const updatePayload = {
      status: "creatives_approved",
      updated_at: new Date().toISOString(),
    };
    if (planDataUpdate) updatePayload.plan_data = planDataUpdate;

    const { data: updated, error: updateErr } = await supabase
      .from("campaign_plans")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json({ error: "Failed to approve creatives" }, { status: 500 });
    }

    // The campaigns table mirrors plan lifecycle for the campaigns list. The
    // existing "approved" pill covers both approved + creatives_approved.
    if (existing.campaign_entity_id) {
      await supabase
        .from("campaigns")
        .update({ status: "approved" })
        .eq("id", existing.campaign_entity_id);
    }

    return NextResponse.json({
      success: true,
      plan: updated,
      bridged: bridgeResult,
    });
  } catch (err) {
    console.error("[plans/approve-creatives]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
