/**
 * propose_plan_edit tool — surface a confirm step for a plan change.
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
import { pickCurrentCountry } from "@/lib/ads/plan/planEditTransforms";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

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
  // Parity with the manual brief editors. These translate to structural
  // plan_data writes (fan-out across ad-sets, nested economics) at apply time
  // — see applyPlanEdit + planEditTransforms.
  "aov_cents",            // product average order value, cents
  "region",               // ISO country code, e.g. "US" / "CA" — fans to every ad-set's geo
  "optimization_event",   // Meta conversion event, e.g. "PURCHASE" / "ADD_TO_CART" / "LEAD"
  "test_angles",          // number of creative angles the test runs
  "test_ads",             // total ad variants across all angles
  // Structural: adds a NEW ad set to the campaign (not a scalar edit). new_value
  // is a small object { role, audience_note } — see applyPlanEdit's buildAddAdSet.
  "add_ad_set",
]);

export function createProposePlanEditTool(context) {
  const { plan, brandKit, planId } = context || {};

  return tool({
    description:
      "Propose one or more changes to the user's open campaign plan. Call this whenever " +
      "the user asks to change anything about a plan that already exists (budget, duration, " +
      "objective, audience, creative angles, targets, etc.). Returns a structured pending_action " +
      "that surfaces a confirm step in the chat. The plan is NOT mutated until the user " +
      "clicks Apply on the card. Bundle everything a request touches into a SINGLE call — the " +
      "card applies all changes together. " +
      "ADDING AN AD SET is a bigger, structural change — treat it as a CONVERSATION, not a one-shot " +
      "card. When the user asks to add an ad set, do NOT call this tool on the first turn. Instead, " +
      "reply in chat with your honest read: is there budget to support another set, should it test a " +
      "different audience or angle than what's running, does it ripple up or down funnel, and would you " +
      "actually recommend it. Give a clear recommendation. If you'd advise against it, say so plainly. " +
      "The user has the final say. THEN, once they want to proceed, WALK THROUGH the setup over a few " +
      "turns before proposing the card — do the whole nine yards, and LEAD each step with your own " +
      "recommendation (the user came for your judgment, not just questions): " +
      "(1) TARGETING — decide who this set targets. Recommend specific interests GROUNDED IN WHAT THE " +
      "PRODUCT ACTUALLY IS and who buys it, not the product's name. If you're not certain of the " +
      "product's category, consult the product catalog / brand context FIRST — a 'Leo Bed' that is a dog " +
      "bed is pet furniture, its buyers are dog owners, NOT interior-design shoppers. Then use " +
      "search_interests to resolve your terms to real Meta interests with audience sizes and recommend " +
      "the 1-2 you'd run and why. " +
      "(2) ADS — do NOT skip this. After targeting is agreed, work the ads WITH the user: recommend how " +
      "many ads and the specific angle(s) you'd run for THIS audience, and get their reaction. " +
      "(3) CREATIVES — ask if they want to share their own images for these ads (they type # to pick an " +
      "asset) or have you generate them from the product image. " +
      "Move at the user's pace; don't cram all steps into one message, and don't jump from targeting " +
      "straight to the card — the ads/creatives conversation happens first. " +
      "ONLY after the WHOLE setup (targeting + ads + creatives) is defined, call this tool ONCE with the " +
      "`add_ad_set` field carrying the full picture — role, audience_note, the resolved `interests`, and " +
      "the `ads` (each with its angle and any shared/generated seed_asset_id) — bundled with a " +
      "`budget_cents` increase if the extra set would push any set below Meta's learning-phase floor, and " +
      "any `objective` shift. On Apply it adds the set with its targeting AND builds the creatives. " +
      "CRITICAL — THE CARD IS CREATED ONLY BY CALLING THIS TOOL. It does not exist until you call it. " +
      "NEVER tell the user a change is 'proposed below', 'ready for your approval', 'the card is up', or " +
      "that you 'put it up' / 'got the IDs and proposed it' UNLESS you actually called propose_plan_edit " +
      "in this SAME response. When the setup is agreed, CALL the tool — do not narrate calling it. " +
      "DO NOT call propose_plan_document for changes — that tool is for first-time plan creation only " +
      "and will error if you call it when a plan already exists.",
    inputSchema: z.object({
      changes: z
        .array(
          z.object({
            field: z
              .string()
              .describe(
                "Field to change. One of: campaign_name, budget_cents, budget_period, " +
                  "schedule.duration_days, schedule.start_date, schedule.end_date, objective, " +
                  "audience.type, audience.description, success_metrics.target_roas, " +
                  "success_metrics.target_cpa_cents, success_metrics.kpis, margin_percent, " +
                  "product_focus, aov_cents, region, optimization_event, test_angles, test_ads, " +
                  "add_ad_set."
              ),
            new_value: z
              .any()
              .describe(
                "The new value. Cents for money (budget_cents, aov_cents, target CPA). " +
                  "Number for durations and test_angles/test_ads. String for objective " +
                  "(e.g. OUTCOME_LEADS), region (ISO country code like CA), and optimization_event " +
                  "(e.g. PURCHASE). Array for kpis. " +
                  "For add_ad_set: an object { role, audience_note, interests?, ads? }. role is " +
                  "\"prospecting\" or \"retargeting\". audience_note is a plain-language line on who this " +
                  "new set targets. interests (optional) is an array of { id, name } you resolved with " +
                  "search_interests — include them so the set launches with real targeting instead of " +
                  "staying broad; omit to keep it broad + Advantage+. ads (optional) is an array of " +
                  "{ angle, seed_asset_id? } describing the ads to build for THIS set — angle is a short " +
                  "line on the creative angle/hook, seed_asset_id is a #-shared or generated image id to " +
                  "build that ad from (omit to generate from the product image). When ads is present, " +
                  "applying the change also kicks off building those creatives for the new set."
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
            "Shown at the top of the change the user reviews and approves."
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

      // An ad set is nothing without ads — never let one reach the card empty.
      // This forces the ads conversation (count → angle per ad → share images (#)
      // or generate) to happen BEFORE the card, exactly like campaign planning.
      const emptyAdSet = changes.find(
        (c) =>
          c.field === "add_ad_set" &&
          (!c.new_value ||
            !Array.isArray(c.new_value.ads) ||
            c.new_value.ads.filter((a) => a && typeof a.angle === "string" && a.angle.trim()).length === 0)
      );
      if (emptyAdSet) {
        return JSON.stringify({
          error:
            "An ad set needs at least one ad. Do NOT propose the card yet. First define the ads WITH the user, " +
            "the same way you would in campaign planning: recommend how many ads this new set should run, propose " +
            "the specific angle for each, and ask whether they'll share their own images (they type # to pick an " +
            "asset) or you should generate from the product image. Then call this tool with add_ad_set.ads = " +
            "[{ angle, seed_asset_id? }, ...] — one entry per ad, each with a real angle.",
        });
      }

      // Filter out no-op changes (AI sometimes includes fields that already match)
      const effectiveChanges = changes.filter((c) => {
        const current = currentFieldValue(plan, c.field);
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
            // Semantic fields resolved to their current value so the card can
            // render the "from" side of the diff.
            aov_cents: currentFieldValue(plan, "aov_cents"),
            region: currentFieldValue(plan, "region"),
            optimization_event: currentFieldValue(plan, "optimization_event"),
            test_angles: currentFieldValue(plan, "test_angles"),
            test_ads: currentFieldValue(plan, "test_ads"),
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

// Resolve a field's CURRENT value, handling the semantic fields that don't map
// to a flat plan_data path (they translate to structural writes at apply time).
function currentFieldValue(plan, field) {
  switch (field) {
    case "region":
      return pickCurrentCountry(plan);
    case "optimization_event":
      return plan?.optimization_event ?? getNested(plan, "campaigns.0.ad_sets.0.optimization_event");
    case "aov_cents":
      return plan?.aov_cents ?? plan?.economics?.aov_cents ?? null;
    case "test_angles":
      return getAdAndAngleCounts(plan).angleCount;
    case "test_ads":
      return getAdAndAngleCounts(plan).adCount;
    default:
      return getNested(plan, field);
  }
}
