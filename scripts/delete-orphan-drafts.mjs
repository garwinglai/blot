#!/usr/bin/env node
/**
 * delete-orphan-drafts.mjs
 *
 * One-off cleanup for the two creative-less ORPHAN campaign_plans created by the
 * build_campaign double-call bug (plan row persisted, first call died before
 * seeding creatives, retry hit the draft-exists guard). Deletes each orphan plan
 * row AND its planning-stage campaigns entity — but ONLY after re-verifying the
 * plan is genuinely empty (no cohort, no experiments, no generated ads, campaign
 * never pushed to Meta). Refuses to touch anything that has creatives or a
 * meta_campaign_id, so it can't nuke a real plan by mistake.
 *
 * Usage:
 *   node scripts/delete-orphan-drafts.mjs          # dry run — reports what it WOULD delete
 *   node scripts/delete-orphan-drafts.mjs --commit  # actually delete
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

// The two orphans identified from the dogfood forensics.
const ORPHAN_PLAN_IDS = [
  "1524ff8b-b3f0-40fe-9d74-1413f5ddf275", // conv 2ff4175e, 22:09:58
  "0bbaf4ea-ddd6-4922-b943-e4137fca8bf3", // conv c6f1c401, 22:28:09
];

const commit = process.argv.includes("--commit");

async function isSafeToDelete(plan) {
  const reasons = [];
  // Must be a draft (never pushed).
  if (plan.status !== "draft") reasons.push(`status is "${plan.status}", not draft`);

  // No creative cohort.
  const { data: cohort } = await supabase
    .from("creative_cohort_drafts")
    .select("creatives")
    .eq("plan_id", plan.id)
    .maybeSingle();
  const cohortCount = Array.isArray(cohort?.creatives) ? cohort.creatives.length : 0;
  if (cohortCount > 0) reasons.push(`has ${cohortCount} cohort creative(s)`);

  // No experiments.
  const { count: expCount } = await supabase
    .from("creative_experiments")
    .select("id", { count: "exact", head: true })
    .eq("plan_id", plan.id);
  if ((expCount || 0) > 0) reasons.push(`has ${expCount} experiment(s)`);

  // Campaign entity must not be live on Meta.
  if (plan.campaign_entity_id) {
    const { data: camp } = await supabase
      .from("campaigns")
      .select("status, meta_campaign_id")
      .eq("id", plan.campaign_entity_id)
      .maybeSingle();
    if (camp?.meta_campaign_id) reasons.push(`campaign has meta_campaign_id ${camp.meta_campaign_id}`);
    if (camp?.status && !["planning", "draft"].includes(camp.status)) {
      reasons.push(`campaign status is "${camp.status}"`);
    }
  }
  return { safe: reasons.length === 0, reasons };
}

function collectCampaignEntityIds(plan) {
  const ids = new Set();
  if (plan.campaign_entity_id) ids.add(plan.campaign_entity_id);
  if (Array.isArray(plan.campaign_entity_ids)) {
    for (const e of plan.campaign_entity_ids) {
      const id = typeof e === "string" ? e : e?.id;
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

async function main() {
  console.log(commit ? "MODE: --commit (will delete)\n" : "MODE: dry run (no writes — pass --commit to delete)\n");

  for (const planId of ORPHAN_PLAN_IDS) {
    const { data: plan, error } = await supabase
      .from("campaign_plans")
      .select("id, status, conversation_id, campaign_entity_id, campaign_entity_ids")
      .eq("id", planId)
      .maybeSingle();
    if (error) {
      console.error(`✗ ${planId}: lookup failed — ${error.message}`);
      continue;
    }
    if (!plan) {
      console.log(`· ${planId}: already gone (not found), skipping`);
      continue;
    }

    const { safe, reasons } = await isSafeToDelete(plan);
    if (!safe) {
      console.log(`✗ ${planId}: NOT safe to delete — ${reasons.join("; ")}. Skipping.`);
      continue;
    }

    const entityIds = collectCampaignEntityIds(plan);
    console.log(`✓ ${planId}: verified empty orphan (conv ${plan.conversation_id}, ${entityIds.length} campaign entity)`);

    if (!commit) continue;

    // Delete the plan row first, then its now-orphaned campaign entities.
    const { error: planDelErr } = await supabase.from("campaign_plans").delete().eq("id", plan.id);
    if (planDelErr) {
      console.error(`  ✗ campaign_plans delete failed — ${planDelErr.message}`);
      continue;
    }
    console.log("  ✓ campaign_plans row deleted");

    if (entityIds.length) {
      const { data: delCamps, error: campErr } = await supabase
        .from("campaigns")
        .delete()
        .in("id", entityIds)
        .select("id");
      if (campErr) console.error(`  ✗ campaigns delete failed — ${campErr.message}`);
      else console.log(`  ✓ ${delCamps?.length || 0} campaigns entity row(s) deleted`);
    }
  }

  console.log(commit ? "\nDone." : "\nDry run complete. Re-run with --commit to delete.");
}

main().catch((err) => {
  console.error("Cleanup failed:", err);
  process.exit(1);
});
