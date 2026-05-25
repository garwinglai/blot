#!/usr/bin/env node
/**
 * reset-creative-test.js
 *
 * Reset a campaign plan back to "draft" so you can re-click Approve and
 * retest the creative-phase entry flow without regenerating the strategy.
 *
 * What it does (atomic-ish, sequential):
 *   1. campaign_plans.status        → "draft"
 *   2. creative_cohort_drafts        → wipes locked_state.phase_state
 *      (per-ad lock booleans on other keys are preserved)
 *   3. campaigns.status              → "draft"  (campaign_entity row)
 *   4. conversations.metadata        → strips campaign_id pin (so re-approve
 *      runs the pinning fix path from scratch)
 *   5. chat_messages                 → deletes everything after the plan-
 *      emit assistant message ("Plan ready below.…"), so the prior creative-
 *      phase auto-send + Blot's response are gone
 *
 * Usage:
 *   node scripts/reset-creative-test.js                # most-recent approved plan
 *   node scripts/reset-creative-test.js <plan_id>      # specific plan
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
  const planIdArg = process.argv[2];

  let plan;
  if (planIdArg) {
    const { data, error } = await supabase
      .from("campaign_plans")
      .select("id, user_id, status, conversation_id, campaign_entity_id, updated_at")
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
      .select("id, user_id, status, conversation_id, campaign_entity_id, updated_at")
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

  // 2. Wipe phase_state from cohort_drafts (preserve any per-ad locks).
  //    Supabase JS doesn't expose JSONB `-` operator, so read-modify-write.
  const { data: cohort } = await supabase
    .from("creative_cohort_drafts")
    .select("plan_id, locked_state, creatives")
    .eq("plan_id", plan.id)
    .maybeSingle();
  if (cohort) {
    const next = { ...(cohort.locked_state || {}) };
    delete next.phase_state;
    const { error } = await supabase
      .from("creative_cohort_drafts")
      .update({ locked_state: next, updated_at: new Date().toISOString() })
      .eq("plan_id", plan.id);
    if (error) throw new Error(`Cohort phase_state wipe failed: ${error.message}`);
    console.log(`✓ creative_cohort_drafts.locked_state.phase_state cleared (${Array.isArray(cohort.creatives) ? cohort.creatives.length : 0} creatives preserved)`);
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

  console.log("\nReset complete. Refresh the browser and click Approve Plan again.");
  console.log(`Conversation: ${plan.conversation_id}`);
}

main().catch((err) => {
  console.error("Reset failed:", err);
  process.exit(1);
});
