/**
 * Plan audit helpers — append-only audit log, version bump detection, strategic snapshots.
 *
 * Version bumps mark moments where Blot should evaluate future performance data
 * differently than data from before the change.
 */

import { getAdSetsFromPlan } from "@/lib/ads/draft";

const BUDGET_CHANGE_THRESHOLD = 0.20; // 20% budget change = version bump

/**
 * Append an audit entry to a plan's audit_log column (atomic JSONB append).
 */
export async function appendAuditEntry(supabase, planId, entry) {
  const timestamped = { timestamp: new Date().toISOString(), ...entry };
  // Atomic single-statement append (see 20260609_append_plan_audit_entry_fn.sql).
  // p_entry is jsonb — pass the object, not a JSON string.
  const { error } = await supabase.rpc("append_plan_audit_entry", {
    p_plan_id: planId,
    p_entry: timestamped,
  });

  // Fallback for the window before the migration is applied: read-modify-write.
  // Not atomic, but correctness-equivalent for a single writer.
  if (error) {
    const { data } = await supabase
      .from("campaign_plans")
      .select("audit_log")
      .eq("id", planId)
      .single();
    const log = Array.isArray(data?.audit_log) ? data.audit_log : [];
    log.push(timestamped);
    await supabase
      .from("campaign_plans")
      .update({ audit_log: log })
      .eq("id", planId);
  }
}

/**
 * Check if changes between old and new plan data warrant a version bump.
 * @returns {{ shouldBump: boolean, trigger: string|null }}
 */
export function checkVersionBump(oldPlanData, newPlanData) {
  if (oldPlanData.objective !== newPlanData.objective) {
    return { shouldBump: true, trigger: "objective_changed" };
  }

  if (oldPlanData.audience?.type !== newPlanData.audience?.type) {
    return { shouldBump: true, trigger: "audience_type_changed" };
  }

  const oldAngles = oldPlanData.creative_direction?.angles || [];
  const newAngles = newPlanData.creative_direction?.angles || [];
  if (JSON.stringify(oldAngles.sort()) !== JSON.stringify(newAngles.sort())) {
    return { shouldBump: true, trigger: "creative_angles_changed" };
  }

  const oldAdSetCount = getAdSetsFromPlan(oldPlanData).length;
  const newAdSetCount = getAdSetsFromPlan(newPlanData).length;
  if (oldAdSetCount !== newAdSetCount) {
    return { shouldBump: true, trigger: "ad_set_structure_changed" };
  }

  if (oldPlanData.budget_cents && newPlanData.budget_cents) {
    const change = Math.abs(newPlanData.budget_cents - oldPlanData.budget_cents) / oldPlanData.budget_cents;
    if (change > BUDGET_CHANGE_THRESHOLD) {
      return { shouldBump: true, trigger: "budget_changed_significantly" };
    }
  }

  if (detectCopyOverhaul(oldPlanData.ad_copy, newPlanData.ad_copy)) {
    return { shouldBump: true, trigger: "major_copy_overhaul" };
  }

  return { shouldBump: false, trigger: null };
}

/**
 * Build a lightweight strategic snapshot for version bump audit entries.
 */
export function buildStrategicSnapshot(planData) {
  return {
    objective: planData.objective,
    budget_cents: planData.budget_cents,
    audience_type: planData.audience?.type || "cold",
    ad_set_count: getAdSetsFromPlan(planData).length,
    creative_angles: planData.creative_direction?.angles || [],
    goal_roas: planData.commitment?.goal_roas || null,
    goal_cost_per_result_cents: planData.commitment?.goal_cost_per_result_cents || null,
    current_phase: planData.current_phase || "learning",
  };
}

/**
 * Detect if >50% of hooks or headlines were replaced (major copy overhaul).
 */
export function detectCopyOverhaul(oldCopy, newCopy) {
  if (!oldCopy || !newCopy) return false;

  const hooksChanged = countReplacements(oldCopy.hooks, newCopy.hooks);
  const headlinesChanged = countReplacements(oldCopy.headlines, newCopy.headlines);

  const oldTotal = (oldCopy.hooks?.length || 0) + (oldCopy.headlines?.length || 0);
  if (oldTotal === 0) return false;

  const totalChanged = hooksChanged + headlinesChanged;
  return totalChanged / oldTotal > 0.5;
}

function countReplacements(oldArr = [], newArr = []) {
  const oldSet = new Set(oldArr);
  return newArr.filter((item) => !oldSet.has(item)).length;
}
