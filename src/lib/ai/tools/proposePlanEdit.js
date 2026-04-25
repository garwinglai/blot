/**
 * propose_plan_edit tool — surface a HITL approval card for a plan change.
 *
 * The AI calls this whenever the user asks to change anything about a plan that
 * already exists. The tool runs the proposed change(s) through the deterministic
 * evaluator and returns a pending_action that the chat UI renders as a
 * PlanEditApprovalCard. The plan is NOT mutated until the user clicks Apply on
 * the card — that's the human-in-the-loop guarantee.
 *
 * Never call this for the very first plan creation in a conversation — use
 * propose_plan_document for that. propose_plan_document will error if it's
 * called on an existing draft.
 */

import { tool } from "ai";
import { z } from "zod";
import { evaluatePlanChange } from "@/lib/ads/business/evaluatePlanChange";

const ALLOWED_FIELDS = new Set([
  "campaign_name",
  "budget_cents",
  "budget_period",
  "schedule.duration_days",
  "schedule.start_date",
  "schedule.end_date",
  "objective",
  "audience.type",
  "audience.description",
  "success_metrics.target_roas",
  "success_metrics.target_cpa_cents",
  "success_metrics.kpis",
  "margin_percent",
  "product_focus",
]);

export function createProposePlanEditTool(context) {
  const { plan, brandKit, planId } = context || {};

  return tool({
    description:
      "Propose one or more changes to the user's open campaign plan. Call this whenever " +
      "the user asks to change anything about a plan that already exists (budget, duration, " +
      "objective, audience, creative angles, targets, etc.). Returns a structured pending_action " +
      "that surfaces a HITL approval card in the chat. The plan is NOT mutated until the user " +
      "clicks Apply on the card. " +
      "DO NOT call propose_plan_document for changes — that tool is for first-time plan creation only " +
      "and will error if you call it when a plan already exists.",
    inputSchema: z.object({
      changes: z
        .array(
          z.object({
            field: z
              .string()
              .describe(
                "Dotted path of the field to change. Examples: budget_cents, schedule.duration_days, " +
                  "objective, audience.type, audience.description, " +
                  "success_metrics.target_cpa_cents, margin_percent."
              ),
            new_value: z
              .any()
              .describe(
                "The new value for the field. Numeric for budgets/durations/CPAs (cents for money), " +
                  "string for objectives and audience descriptions, array for angles/kpis."
              ),
            user_reason: z
              .string()
              .optional()
              .describe("Optional one-sentence reason the user gave for wanting this change."),
          })
        )
        .min(1)
        .describe("One or more proposed changes. Bundle multi-field requests into a single call."),
      summary: z
        .string()
        .describe(
          "One-sentence plain-language summary of what the user is asking to change. " +
            "Will appear in the approval card header."
        ),
    }),
    execute: async ({ changes, summary }) => {
      if (!plan || !planId) {
        return JSON.stringify({
          error: "No active plan in this conversation. Use propose_plan_document to create one first.",
        });
      }

      // Validate field paths
      const invalidFields = changes
        .map((c) => c.field)
        .filter((f) => !ALLOWED_FIELDS.has(f));
      if (invalidFields.length > 0) {
        return JSON.stringify({
          error: `Unsupported field(s): ${invalidFields.join(", ")}. Supported fields: ${Array.from(
            ALLOWED_FIELDS
          ).join(", ")}.`,
        });
      }

      // Filter out no-op changes (AI sometimes includes fields that already match)
      const effectiveChanges = changes.filter((c) => {
        const current = getNested(plan, c.field);
        return current !== c.new_value;
      });
      if (effectiveChanges.length === 0) {
        return JSON.stringify({ error: "No changes needed — the plan already has those values." });
      }

      // Run the deterministic evaluator
      const evaluation = evaluatePlanChange({
        plan,
        brandKit,
        proposedChanges: effectiveChanges.map((c) => ({ field: c.field, newValue: c.new_value })),
      });

      const pendingAction = {
        action: "update_plan",
        payload: {
          plan_id: planId,
          changes: effectiveChanges,
          summary,
          evaluation,
          // Snapshot of the plan AT THE TIME the edit was proposed, used by the
          // PlanEditApprovalCard to render the "from" value in each diff row.
          // Captures only the fields the card knows how to render to keep the
          // payload small.
          plan_snapshot: {
            campaign_name: plan.campaign_name,
            objective: plan.objective,
            budget_cents: plan.budget_cents,
            budget_period: plan.budget_period,
            schedule: plan.schedule,
            audience: plan.audience,
            success_metrics: plan.success_metrics,
            margin_percent: plan.margin_percent,
            product_focus: plan.product_focus,
          },
        },
        reason: evaluation.reasoning,
      };

      return JSON.stringify({ pending_action: pendingAction });
    },
  });
}

function getNested(obj, path) {
  if (!obj || !path) return undefined;
  return path.split(".").reduce((cur, key) => cur?.[key], obj);
}
