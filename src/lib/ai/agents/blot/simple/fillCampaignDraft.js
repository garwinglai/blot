/**
 * edit_plan with action fill — write settings straight into a draft the OWNER is
 * building by hand.
 *
 * ⚠️ IT WRITES WITHOUT AN APPROVAL CARD, AND THAT IS DELIBERATE. Every other
 * plan mutation goes through edit_plan with action propose, which puts a card up and waits
 * for a click — right for a plan Blot authored, where an unrequested change is a
 * change to Blot's own work. Here the owner is filling in a form and has asked
 * Blot to fill part of it: making them approve their own request twice turns
 * "finish the rest" into a chore. Nothing here is live — the draft is in front
 * of them, every field is editable, and the LAUNCH is still a click. The
 * human-in-the-loop gate sits where money starts, not on a form field.
 *
 * Two things keep that honest:
 *   1. The prompt (MANUAL_BUILD_BLOCK) requires Blot to ASK before guessing any
 *      setting it cannot infer. A filled field reads as decided.
 *   2. Every call returns a RECEIPT — the real before/after of what landed,
 *      diffed from the stored plan, not from what the model meant to write. That
 *      is what "what did you change?" is answered from.
 *
 * It shares edit_plan with action propose's field vocabulary and its payload builder, so the
 * two paths can never disagree about what a field name means.
 */

import { tool } from "ai";
import { loadDraftRow } from "@/lib/ads/cohortDraft/draftStore";
import { z } from "zod";
import { buildPlanEditPayload } from "@/lib/ads/business/applyPlanEdit";
import { deepMergePlanData } from "@/lib/ads/plan/planEditTransforms";
import { mergeLedger } from "@/lib/ads/business/editLedger";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { buildCompleteness, describeMissing } from "@/lib/ads/plan/completeness";

/**
 * Fields this tool refuses.
 *
 * ⚠️ CREATIVE IS A CONVERSATION, NOT A FILL. An angle and a hook are the part of
 * a campaign the owner has an opinion about and the part Blot is most likely to
 * get wrong on one pass. Writing them silently would put words in the ad without
 * anyone having read them — and generating an image costs real money nobody
 * asked to spend. Blot talks those through and uses the creative tools.
 */
const REFUSED = new Set(["test_angles", "test_ads", "add_ad_set", "set_ad_set_count"]);

const REFUSAL_HINT =
  "This tool only fills in SETTINGS. Angles, hooks, ad copy and images go through the normal creative "
  + "conversation, and adding or removing ad sets is a structural change the owner makes from Add more "
  + "(or that you propose with edit_plan with action propose). Drop those fields and call again with the rest.";

export function createFillCampaignDraftTool(ctx) {
  const { supabase, userId, planId, plan } = ctx || {};

  return tool({
    description:
      "Write settings straight into the campaign draft the owner is building by hand. Use it when they "
      + "ask you to fill something in, finish the rest, or set a specific field — there is no approval "
      + "card and no click; the change lands and the form updates in front of them. "
      + "ASK FIRST FOR ANYTHING YOU CANNOT INFER. A budget nobody named, a region you cannot read off "
      + "their business, a conversion event that depends on what their pixel actually fires: ask one "
      + "short question and wait. A field you filled with a plausible guess reads as decided and nobody "
      + "checks it again. "
      + "Bundle everything into ONE call — it applies together and hands you back a receipt of exactly "
      + "what changed, which is what you read back to them. "
      + "SETTINGS ONLY: it refuses angles, ad copy, and adding or removing ad sets. "
      + "Same field names as edit_plan with action propose.",
    inputSchema: z.object({
      changes: z
        .array(
          z.object({
            field: z
              .string()
              .describe(
                "Field to set. Campaign-level: campaign_name, budget_cents, budget_period, "
                  + "schedule.duration_days, schedule.start_date, schedule.end_date, objective, "
                  + "region, optimization_event, margin_percent, aov_cents, budget_control (\"CBO\"|\"ABO\"), "
                  + "bid_strategy, lead_conversion_location (\"WEBSITE\"|\"INSTANT_FORM\"), spend_cap_cents. "
                  + "Per-ad-set (REQUIRE ad_set_index, 0-based): adset_optimization_event, adset_budget, "
                  + "adset_audience, adset_interests, adset_geo, adset_destination, adset_placements, "
                  + "adset_languages, adset_attribution, adset_dayparting, adset_custom_audiences, adset_name.",
              ),
            new_value: z
              .any()
              .describe(
                "The value. Cents for money (budget_cents, aov_cents, spend_cap_cents). A string for "
                  + "objective (OUTCOME_LEADS), region (an ISO country code like CA), and "
                  + "optimization_event (PURCHASE). Same shapes edit_plan with action propose takes.",
              ),
            ad_set_index: z
              .number()
              .int()
              .optional()
              .describe("0-based ad-set index. REQUIRED for the adset_* fields, ignored otherwise."),
            why: z
              .string()
              .describe(
                "One short line on why THIS value — the fact you read it off, not a restatement of the "
                  + "field. It is recorded with the change so the owner can see your reasoning later.",
              ),
          }),
        )
        .min(1),
      summary: z
        .string()
        .describe("One plain sentence on what you are filling in and why, in your own voice."),
    }),
    execute: async ({ changes, summary }) => {
      if (!planId || !plan) {
        return JSON.stringify({
          error: "no_draft_in_context",
          hint: "There's no draft in scope for this conversation, so there's nothing to fill in.",
        });
      }

      const refused = (changes || []).filter((c) => REFUSED.has(c.field));
      if (refused.length) {
        return JSON.stringify({
          error: "unsupported_fields",
          fields: refused.map((c) => c.field),
          hint: REFUSAL_HINT,
        });
      }

      // The form dims from here until the write lands, so the owner sees their
      // own fields being filled rather than finding out from the reply.
      ctx.emitSSE?.({ type: "plan_filling", planId });

      // Same pure builder edit_plan with action propose's approval card runs, so a field
      // name means one thing on both paths. `regenerate` is deliberately
      // dropped: the cascade rebuilds Blot's own derived reasoning, and on a
      // hand-built draft there is none to rebuild — running it would overwrite
      // the owner's structure with a generated one.
      const { updates } = buildPlanEditPayload({ changes, planData: plan });
      if (!updates || Object.keys(updates).length === 0) {
        ctx.emitSSE?.({ type: "plan_filled", planId, failed: true });
        return JSON.stringify({
          error: "no_effect",
          hint: "Those changes resolved to nothing. Check the field names against the list in this tool's description.",
        });
      }

      const merged = deepMergePlanData(plan, updates);

      // The RECEIPT: the real before → after, read off the stored plan through
      // the same display strings the edit ledger uses. Computed from the data,
      // never from the arguments — a value the merge silently ignored has to be
      // absent here too, or the read-back would claim a change that never landed.
      const { entries } = mergeLedger(null, plan, merged);
      const receipt = entries.map((e) => ({ field: e.label, from: e.from, to: e.to }));

      const { error } = await supabase
        .from("campaign_plans")
        .update({ plan_data: merged, updated_at: new Date().toISOString() })
        .eq("id", planId)
        .eq("user_id", userId);

      if (error) {
        console.error("[edit_plan with action fill] write failed", error.message);
        // Lift the dim — nothing landed, and a form greyed out forever over a
        // failed write is worse than the failure.
        ctx.emitSSE?.({ type: "plan_filled", planId, failed: true });
        return JSON.stringify({
          error: "write_failed",
          hint: "The draft did not save. Tell the owner plainly that nothing changed and offer to try again — do NOT describe the change as if it landed.",
        });
      }

      // A durable record of what Blot filled in and why. "What did you change?"
      // is answered from here rather than from the model's memory of its own
      // intentions, which is the difference between a receipt and a claim.
      appendAuditEntry(supabase, planId, {
        type: "blot_fill",
        summary,
        changes: changes.map((c) => ({ field: c.field, value: c.new_value, why: c.why })),
      }).catch(() => {});

      // Refresh the panel. The form is open beside the chat, so the owner should
      // watch the fields land rather than find out from the reply.
      ctx.emitSSE?.({ type: "plan_filled", planId, plan_data: merged, receipt });

      // What is STILL missing, including the ad boxes — those live on the cohort
      // row, and without reading it every ad set reports "needs a finished ad"
      // even when it has three. One indexed read; best-effort.
      let creatives = [];
      try {
        const cohort = await loadDraftRow(supabase, userId, planId);
        creatives = Array.isArray(cohort?.creatives) ? cohort.creatives : [];
      } catch {}
      const remaining = describeMissing(buildCompleteness({ planData: merged, creatives }));

      console.info("[chat:flow] edit_plan with action fill applied", {
        plan_id: planId,
        fields: changes.map((c) => c.field),
        receipt_rows: receipt.length,
      });

      return JSON.stringify({
        applied: true,
        receipt,
        still_missing: remaining,
        note:
          "The draft is updated and the form has already refreshed. Read the receipt back in a sentence "
          + "or two — what you set and why — using ONLY the rows above; a field you asked for that is not "
          + "in the receipt did not change. If still_missing is non-empty, say what is left (asking for "
          + "anything you need rather than guessing it). Ad copy and images are not part of this and are "
          + "never filled silently.",
      });
    },
  });
}
