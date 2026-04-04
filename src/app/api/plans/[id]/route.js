/**
 * GET /api/plans/:id — Fetch plan by ID
 * PATCH /api/plans/:id — Update plan fields (direct editing + chat-driven updates)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildGoalRecommendation } from "@/playbooks/objectivePlacementPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { computeBudgetBreakdown } from "@/lib/ads/business/budgetComputation";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { appendAuditEntry, checkVersionBump, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { toDailyCents } from "@/lib/utils/budget";

export async function GET(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: plan, error } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (error || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    return NextResponse.json({ plan });
  } catch (err) {
    console.error("[plans/get]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { plan_data: updates, status: newStatus, regenerate } = body;

    // Fetch existing plan
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, plan_data, status, version")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    const updatePayload = { updated_at: new Date().toISOString() };

    if (updates && typeof updates === "object") {
      updatePayload.plan_data = { ...existing.plan_data, ...updates };
    }

    // Regenerate deterministic fields when requested
    if (regenerate?.length > 0 && updatePayload.plan_data) {
      const pd = updatePayload.plan_data;

      if (regenerate.includes("goal")) {
        const goalKey = (pd.objective || "").replace("OUTCOME_", "").toLowerCase() || "leads";
        pd.goal_recommendation = buildGoalRecommendation({
          userGoal: goalKey,
          dailyCents: pd.budget_cents || 5000,
          aovCents: pd.aov_cents,
          marginPct: pd.margin_percent,
          businessModel: inferBusinessModel({ industry: pd.industry_category, business_type: pd.business_type }),
        });
      }

      if (regenerate.includes("budget") || regenerate.includes("goal")) {
        const durationDays = pd.schedule?.duration_days || 14;
        const dailyCents = toDailyCents(pd.budget_cents || 5000, pd.budget_period || "daily", durationDays);
        const totalCents = dailyCents * durationDays;
        const breakdown = computeBudgetBreakdown(totalCents);
        pd.budget_tier = getBudgetTier(dailyCents);
        pd.estimated_reach_low = breakdown.estimatedReachLow;
        pd.estimated_reach_high = breakdown.estimatedReachHigh;
        const goalKey = (pd.objective || "").replace("OUTCOME_", "").toLowerCase() || "leads";
        pd.goal_recommendation = buildGoalRecommendation({
          userGoal: goalKey,
          dailyCents,
          aovCents: pd.aov_cents,
          marginPct: pd.margin_percent,
          businessModel: inferBusinessModel({ industry: pd.industry_category, business_type: pd.business_type }),
        });
        const metaObj = pd.objective?.startsWith("OUTCOME_") ? pd.objective : `OUTCOME_${pd.objective || "LEADS"}`;
        pd.viability = learningPhaseViabilityCheck({
          dailyBudgetCents: dailyCents,
          targetCpaCents: pd.success_metrics?.target_cpa_cents || null,
          adSetCount: pd.ad_sets?.length || 1,
          metaObjective: metaObj,
          industryCategory: pd.industry_category || null,
          brandKit: { industry: pd.industry_category, business_type: pd.business_type },
        });
        updatePayload.viability = pd.viability;
      }
    }

    if (newStatus) {
      updatePayload.status = newStatus;
    }

    // Version bump + audit for post-launch plans only
    const isLaunched = existing.status !== "draft";
    let versionBump = { shouldBump: false, trigger: null };

    if (isLaunched && updatePayload.plan_data) {
      versionBump = checkVersionBump(existing.plan_data, updatePayload.plan_data);
      if (versionBump.shouldBump) {
        updatePayload.version = (existing.version || 1) + 1;
      }
    }

    const { data: plan, error: updateErr } = await supabase
      .from("campaign_plans")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      console.error("[plans/patch]", updateErr);
      return NextResponse.json({ error: "Failed to update plan" }, { status: 500 });
    }

    // Write audit entries for post-launch plans
    if (isLaunched && updates) {
      const changedFields = Object.keys(updates);
      if (versionBump.shouldBump) {
        await appendAuditEntry(supabase, id, {
          action: "version_bump",
          version: plan.version,
          trigger: versionBump.trigger,
          action_type: "user_edit",
          by: "user",
          source: "ui",
          snapshot: buildStrategicSnapshot(plan.plan_data),
        });
      }
      await appendAuditEntry(supabase, id, {
        action: "plan_updated",
        reason: `Changed: ${changedFields.join(", ")}`,
        trigger: versionBump.trigger || "user_edit",
        action_type: "user_edit",
        by: "user",
        source: "ui",
      });
    }

    return NextResponse.json({ plan });
  } catch (err) {
    console.error("[plans/patch]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
