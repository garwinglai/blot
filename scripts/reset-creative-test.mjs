#!/usr/bin/env node
/**
 * reset-creative-test.js
 *
 * Reset a campaign plan back to "draft" so you can re-click Approve and
 * retest the creative-phase entry flow without regenerating the strategy.
 *
 * What it does (atomic-ish, sequential):
 *   1. campaign_plans.status        → "draft"
 *   2. creative_cohort_drafts        → wipes creatives[] AND locked_state
 *      (full fresh-state reset so re-approve triggers a clean batch
 *      generation with the current schema. Without this, runBatch
 *      skips any ad whose status==="complete" — meaning prior gens
 *      using an older schema stick around and the new code path
 *      never runs.)
 *   3. campaigns.status              → "draft"  (campaign_entity row)
 *   4. conversations.metadata        → strips campaign_id pin (so re-approve
 *      runs the pinning fix path from scratch)
 *   5. chat_messages                 → deletes everything after the plan-
 *      emit assistant message ("Plan ready below.…"), so the prior creative-
 *      phase auto-send + Blot's response are gone
 *
 * Usage:
 *   node scripts/reset-creative-test.js                       # most-recent approved plan
 *   node scripts/reset-creative-test.js <plan_id>             # specific plan
 *   node scripts/reset-creative-test.js --keep-draft          # + seed working_draft
 *   node scripts/reset-creative-test.js <plan_id> --keep-draft
 *
 *   --keep-draft: after the reset, writes a synthesized working_draft to
 *     conversations.metadata so PlanningPill renders. All required
 *     user_inputs come back filled — exercises the "View Plan" glass-panel
 *     pill mode (pill.isComplete + hasPlan). Without this flag the pill
 *     stays hidden because the original plan-emit wiped working_draft.
 *
 * Needs SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "..", ".env.local");
const env = Object.fromEntries(
  readFileSync(envPath, "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const idx = line.indexOf("=");
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  const argv = process.argv.slice(2);
  const keepDraft = argv.includes("--keep-draft");
  const planIdArg = argv.find((a) => !a.startsWith("--")) || null;

  let plan;
  if (planIdArg) {
    const { data, error } = await supabase
      .from("campaign_plans")
      .select("id, user_id, status, conversation_id, campaign_entity_id, updated_at, plan_data")
      .eq("id", planIdArg)
      .maybeSingle();
    if (error || !data) {
      console.error(`Plan ${planIdArg} not found:`, error?.message);
      process.exit(1);
    }
    plan = data;
  } else {
    const { data, error } = await supabase
      .from("campaign_plans")
      .select("id, user_id, status, conversation_id, campaign_entity_id, updated_at, plan_data")
      .eq("status", "approved")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) {
      console.error("No approved plan found:", error?.message);
      process.exit(1);
    }
    plan = data;
    console.log(`No plan_id given — using most-recent approved plan: ${plan.id}`);
  }

  console.log("Target:", {
    plan_id: plan.id,
    current_status: plan.status,
    conversation_id: plan.conversation_id,
    campaign_entity_id: plan.campaign_entity_id,
  });

  // 1. Plan → draft (only if currently approved; otherwise leave alone)
  if (plan.status === "approved") {
    const { error } = await supabase
      .from("campaign_plans")
      .update({ status: "draft", updated_at: new Date().toISOString() })
      .eq("id", plan.id);
    if (error) throw new Error(`Plan status update failed: ${error.message}`);
    console.log("✓ campaign_plans.status → draft");
  } else {
    console.log(`· campaign_plans.status already "${plan.status}", skipping`);
  }

  // 2. Full reset of cohort_drafts: wipe creatives[] and locked_state.
  //    runBatch skips ads whose status==="complete", so leaving the
  //    prior gens in place means re-approving fast-forwards past
  //    generation and the new schema/code paths never exercise. We
  //    also wipe per-ad locks alongside since they're indexed by
  //    ad_index — orphaning them risks the new ad 3 inheriting a lock
  //    from a previous ad 3 that's no longer in the table.
  const { data: cohort } = await supabase
    .from("creative_cohort_drafts")
    .select("plan_id, locked_state, creatives")
    .eq("plan_id", plan.id)
    .maybeSingle();
  if (cohort) {
    const priorCount = Array.isArray(cohort.creatives) ? cohort.creatives.length : 0;
    const { error } = await supabase
      .from("creative_cohort_drafts")
      .update({
        creatives: [],
        locked_state: {},
        updated_at: new Date().toISOString(),
      })
      .eq("plan_id", plan.id);
    if (error) throw new Error(`Cohort wipe failed: ${error.message}`);
    console.log(`✓ creative_cohort_drafts.creatives wiped (${priorCount} prior ad${priorCount === 1 ? "" : "s"} removed) and locked_state cleared`);
  } else {
    console.log("· no creative_cohort_drafts row, skipping");
  }

  // 3. Campaign entity status → draft
  if (plan.campaign_entity_id) {
    const { error } = await supabase
      .from("campaigns")
      .update({ status: "draft", updated_at: new Date().toISOString() })
      .eq("id", plan.campaign_entity_id);
    if (error) throw new Error(`Campaign entity update failed: ${error.message}`);
    console.log("✓ campaigns.status → draft");
  }

  // 4. Strip campaign_id pin from conversation metadata (so re-approve
  //    tests the pinning fix path).
  if (plan.conversation_id) {
    const { data: conv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", plan.conversation_id)
      .maybeSingle();
    if (conv?.metadata?.campaign_id) {
      const nextMeta = { ...conv.metadata };
      delete nextMeta.campaign_id;
      // Also strip type:"campaign" if it was set by the pin
      if (nextMeta.type === "campaign") delete nextMeta.type;
      const { error } = await supabase
        .from("conversations")
        .update({ metadata: nextMeta })
        .eq("id", plan.conversation_id);
      if (error) throw new Error(`Conversation metadata update failed: ${error.message}`);
      console.log("✓ conversations.metadata.campaign_id stripped");
    } else {
      console.log("· conversations.metadata had no campaign_id, skipping");
    }
  }

  // 5. Delete chat_messages created after the plan-emit message.
  //    We find the last assistant message whose content starts with "Plan ready"
  //    (the standard emit preamble) and delete everything strictly after it.
  if (plan.conversation_id) {
    const { data: emitMsg } = await supabase
      .from("chat_messages")
      .select("id, created_at")
      .eq("conversation_id", plan.conversation_id)
      .eq("role", "assistant")
      .ilike("content", "Plan ready%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (emitMsg) {
      const { data: deleted, error } = await supabase
        .from("chat_messages")
        .delete()
        .eq("conversation_id", plan.conversation_id)
        .gt("created_at", emitMsg.created_at)
        .select("id");
      if (error) throw new Error(`Chat message delete failed: ${error.message}`);
      console.log(`✓ deleted ${deleted?.length || 0} post-emit chat message(s)`);
    } else {
      console.log("· no plan-emit message found, skipping chat cleanup");
    }
  }

  // 6. Optional: seed working_draft so PlanningPill shows the View Plan
  //    glass-panel mode. Plan-emit normally wipes working_draft (see
  //    resumeHelpers.js:17-19), which means the pill returns null post-
  //    emit. Writing a synthesized draft with all required user_inputs
  //    filled puts pill.isComplete=true; hasPlan is already true (the
  //    plan row + active_plan_id metadata still exist), so the pill
  //    flips to View Plan mode on next render.
  //
  //    Values are stubs keyed by the field names PlanningPill checks in
  //    src/components/features/chat/PlanningPill/pillState.js. We pull
  //    product_id_choice from plan_data when available so downstream UI
  //    that resolves the product doesn't blank out; everything else just
  //    needs to be truthy for the checklist predicates.
  if (keepDraft && plan.conversation_id) {
    const planData = plan.plan_data || {};
    const productId =
      planData.product_id ||
      planData.products?.[0]?.id ||
      planData.campaigns?.[0]?.product_id ||
      "stub-product";
    const customerListChoice =
      planData.customer_list_id ||
      planData.audience?.customer_list_id ||
      "cold_prospecting";
    const geoIntent =
      planData.geo ||
      planData.targeting?.geo ||
      { countries: ["US"], regions: [] };

    const seededDraft = {
      title: planData.campaign_name || "Seeded draft",
      user_inputs: {
        product_id_choice: productId,
        aov_acked_for_product: { [productId]: new Date().toISOString() },
        customer_list_choice: customerListChoice,
        geo_intent: geoIntent,
        budget_intent: {
          confirmed_at: new Date().toISOString(),
          // Pull a sensible budget shape from plan_data if available, otherwise stub.
          daily_budget: planData.daily_budget || planData.campaigns?.[0]?.daily_budget || 30,
          duration_days: planData.duration_days || 14,
        },
      },
    };

    const { data: conv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", plan.conversation_id)
      .maybeSingle();

    // active_plan_id is what useChatOrchestration reads to compute hasPlan,
    // which gates onViewPlan on PlanningPill. Some conversations never had
    // it written (or had it cleared); without it the pill stays in
    // checklist mode even with a complete working_draft. Stamp it here.
    const nextMeta = {
      ...(conv?.metadata || {}),
      working_draft: seededDraft,
      active_plan_id: plan.id,
    };
    const { error } = await supabase
      .from("conversations")
      .update({ metadata: nextMeta })
      .eq("id", plan.conversation_id);
    if (error) throw new Error(`working_draft seed failed: ${error.message}`);
    console.log("✓ conversations.metadata.working_draft + active_plan_id seeded (→ View Plan pill)");
  }

  console.log("\nReset complete. Refresh the browser and click Approve Plan again.");
  console.log(`Conversation: ${plan.conversation_id}`);
}

main().catch((err) => {
  console.error("Reset failed:", err);
  process.exit(1);
});
