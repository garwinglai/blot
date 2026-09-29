/**
 * Set the owner's own goal on a plan: the one write that moves a campaign's goal.
 *
 * ⚠️ ONLY THE OWNER'S APPROVAL REACHES THIS. revise_goal proposes (a card with the old and new goal);
 * the card's Apply calls POST /api/plans/[id]/goal, which calls this. Blot never moves a goal itself.
 *
 * ⚠️ NOTHING IS PATCHED. The recorded strategy re-runs through recordStrategy with the owner's figure
 * as `owner_goal_cents`, so the expected cost and every volume are re-derived from the market and
 * only the bar changes. The new commitment supersedes the old one, which is kept, so every read
 * made against the old goal still says what it was graded on.
 */
import { recordStrategy } from "@/lib/ads/campaignFlow/strategy/recordStrategy";
import { readStrategyRecord, currentStrategy } from "@/lib/ads/campaignFlow/strategy/strategyRecord";
import { buildCommitment, withCommitment, currentSettings, readCommitment } from "./planCommitment";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

export async function applyOwnerGoal({
  supabase, userId, planId, conversationId, conversation, productId, cents = null, why,
  industry = null, currency = "USD", record = recordStrategy,
  // true re-derives Blot's goal from the plan's evidence as it stands (a close rate, price or margin
  // the owner has since given), clearing any goal of their own. false sets `cents` as theirs.
  reprice = false,
}) {
  const current = currentStrategy(readStrategyRecord(conversation, { productId }));
  if (!current?.strategy) return { applied: false, error: "no_strategy" };

  const { data: row } = await supabase
    .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", userId).maybeSingle();
  if (!row) return { applied: false, error: "plan_not_found" };
  const planData = row.plan_data || {};
  const was = readCommitment(planData)?.goal_cost_per_result_cents ?? null;

  const result = await record({
    supabase, userId, conversationId, conversation, productId, industry, currency,
    strategy: { ...current.strategy, owner_goal_cents: reprice ? null : cents },
  });
  if (!result.recorded) return { applied: false, fix_these: result.fix_these };

  const after = currentStrategy(readStrategyRecord(conversation, { productId }));
  const { adCount, angleCount } = getAdAndAngleCounts(planData) || {};
  // Baselined on the plan as it stands, so repriceCommitment reports no drift on a campaign
  // nobody touched. A budget change is its own approval.
  const commitment = buildCommitment({
    strategy: { ...after?.strategy, goal_cost_why: why || after?.strategy?.goal_cost_why },
    math: after?.math || null, versionN: result.version ?? null, nowIso: new Date().toISOString(),
    builtSettings: currentSettings(planData, { adCount, angleCount }),
  });
  const next = withCommitment(planData, commitment);
  if (!commitment || next === planData) return { applied: false, error: "commitment_unchanged" };
  const goal = commitment.goal_cost_per_result_cents;

  const { error } = await supabase
    .from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", userId);
  if (error) return { applied: false, error: "write_failed" };
  await appendAuditEntry(supabase, planId, {
    action: "goal_revised", by: "user",
    reason: `Goal per result ${was ?? "unset"} to ${goal} cents, ${reprice ? "re-derived from what the owner told Blot, approved by the owner" : "set by the owner"}. ${why || ""}`.trim(),
  }).catch(() => null);

  return { applied: true, goal_cost_per_result_cents: goal, was_cents: was, numbers: result.numbers };
}
