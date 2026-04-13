/**
 * GET /api/plans/:id — Fetch plan by ID
 * PATCH /api/plans/:id — Update plan fields (direct editing + chat-driven updates)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildGoalRecommendation } from "@/playbooks/objectivePlacementPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { computeBudgetBreakdown } from "@/lib/ads/business/budgetComputation";
import { getBudgetTier, BUDGET_TIERS } from "@/lib/ads/business/tiers";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { appendAuditEntry, checkVersionBump, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { toDailyCents } from "@/lib/utils/budget";
import { getDecisionWhyTemplates, getLearningPhaseTemplate } from "@/playbooks/educationPlaybook";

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
      // Special-case: user_overrides is an append-only audit log of moments where
      // the user picked their own value over Blot's recommendation. The client
      // sends a `_user_overrides_append` field instead of `user_overrides` so we
      // can read the existing array server-side and append atomically — avoiding
      // a race where two rapid edits both read a stale snapshot and the second
      // overwrites the first's append.
      const { _user_overrides_append, ...rest } = updates;
      updatePayload.plan_data = deepMergePlanData(existing.plan_data || {}, rest);
      if (Array.isArray(_user_overrides_append) && _user_overrides_append.length > 0) {
        const existingOverrides = Array.isArray(existing.plan_data?.user_overrides)
          ? existing.plan_data.user_overrides
          : [];
        updatePayload.plan_data.user_overrides = [...existingOverrides, ..._user_overrides_append];
      }
    }

    // Regenerate deterministic fields when requested
    if (regenerate?.length > 0 && updatePayload.plan_data) {
      const pd = updatePayload.plan_data;

      if (regenerate.includes("goal")) {
        const goalKey = (pd.objective || "").replace("OUTCOME_", "").toLowerCase() || "leads";
        const goalDailyCents = toDailyCents(pd.budget_cents || 5000, pd.budget_period || "daily", pd.schedule?.duration_days || 14);
        pd.goal_recommendation = buildGoalRecommendation({
          userGoal: goalKey,
          dailyCents: goalDailyCents,
          aovCents: pd.aov_cents,
          marginPct: pd.margin_percent,
          businessModel: inferBusinessModel({ industry: pd.industry, business_type: pd.business_type }),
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
          businessModel: inferBusinessModel({ industry: pd.industry, business_type: pd.business_type }),
        });
        const metaObj = pd.objective?.startsWith("OUTCOME_") ? pd.objective : `OUTCOME_${pd.objective || "LEADS"}`;
        pd.viability = learningPhaseViabilityCheck({
          dailyBudgetCents: dailyCents,
          targetCpaCents: pd.success_metrics?.target_cpa_cents || null,
          adSetCount: pd.ad_sets?.length || 1,
          metaObjective: metaObj,
          industryCategory: pd.industry || null,
          brandKit: { industry: pd.industry, business_type: pd.business_type },
        });
        updatePayload.viability = pd.viability;
      }

      // Regenerate decision_whys + learning_phase whenever a relevant field changed,
      // so the rationale ledger stays fresh after any chat-driven plan edit.
      if (regenerate.includes("decision_whys") || regenerate.includes("learning_phase")) {
        const durationDays = pd.schedule?.duration_days || 14;
        const dailyCents = toDailyCents(pd.budget_cents || 5000, pd.budget_period || "daily", durationDays);
        const tier = pd.budget_tier || getBudgetTier(dailyCents);
        const tierDef = BUDGET_TIERS[tier];
        const objectiveKey = (pd.objective || "").replace("OUTCOME_", "") || "LEADS";
        pd.decision_whys = getDecisionWhyTemplates({
          objective: objectiveKey,
          audienceType: pd.audience?.type || "cold",
          budgetTier: tier,
          creativeMixCount: (pd.creative_mix?.hooks || 0) + (pd.creative_mix?.headlines || 0),
          refreshCadence: tierDef?.refreshCadence || pd.refresh_cadence || "biweekly",
        });
        pd.learning_phase = getLearningPhaseTemplate({
          dailyBudgetCents: dailyCents,
          objective: objectiveKey,
          durationDays,
        });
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

/**
 * Recursively merge `updates` into `base`, preserving sibling fields inside
 * nested objects. Arrays and primitives in `updates` overwrite the value in
 * `base` (no array concatenation — that's the caller's job, e.g. user_overrides
 * is appended client-side before being passed in).
 */
function deepMergePlanData(base, updates) {
  if (base == null || typeof base !== "object" || Array.isArray(base)) {
    return updates;
  }
  if (updates == null || typeof updates !== "object" || Array.isArray(updates)) {
    return updates;
  }
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      result[key] &&
      typeof result[key] === "object" &&
      !Array.isArray(result[key])
    ) {
      result[key] = deepMergePlanData(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}
