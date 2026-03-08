/**
 * GET /api/plans/:id — Fetch plan by ID
 * PATCH /api/plans/:id — Update plan fields (direct editing + chat-driven updates)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildGoalRecommendation } from "@/playbooks/objectivePlacementPlaybook";
import { computeBudgetBreakdown } from "@/lib/ads/business/budgetComputation";
import { getBudgetTier } from "@/lib/ads/business/tiers";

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
      .select("id, plan_data, status")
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
        });
      }

      if (regenerate.includes("budget")) {
        const dailyCents = pd.budget_cents || 5000;
        const durationDays = pd.schedule?.duration_days || 14;
        const totalCents = dailyCents * durationDays;
        const breakdown = computeBudgetBreakdown(totalCents);
        pd.budget_tier = getBudgetTier(dailyCents);
        pd.estimated_reach_low = breakdown.estimatedReachLow;
        pd.estimated_reach_high = breakdown.estimatedReachHigh;
        // Re-check goal alignment with new budget
        const goalKey = (pd.objective || "").replace("OUTCOME_", "").toLowerCase() || "leads";
        pd.goal_recommendation = buildGoalRecommendation({
          userGoal: goalKey,
          dailyCents,
          aovCents: pd.aov_cents,
          marginPct: pd.margin_percent,
        });
      }
    }

    if (newStatus) {
      updatePayload.status = newStatus;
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

    return NextResponse.json({ plan });
  } catch (err) {
    console.error("[plans/patch]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
