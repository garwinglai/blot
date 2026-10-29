#!/usr/bin/env node
/**
 * clean-imported-plans.mjs
 *
 * One-off clean-up for the plans the old generator (generateInferredPlan, deleted 2026-10-29) wrote
 * for campaigns built outside Blot, and the learnings written from them.
 *
 * Those plans back-cast numbers from what the campaign already cost and stored them as if Blot had
 * planned them: a goal and a "break-even" (predictions), a store-wide AOV, a 14-day minimum flight
 * (game_plan), a canned assessment and recommendations, and a seeded watch list against that goal.
 * They were saved as status "draft", which "delete all conversations" wipes. Learnings written from
 * them carry a forecast miss that never happened, a "stopped early" verdict judged against the fake
 * flight, and next-campaign advice built from both ("Scale budget on next campaign"), which the plan
 * builder and the creative step read for the owner's next campaign.
 *
 * Per plan (campaign_plans.source = 'meta_inferred'):
 *   - drop the generator's invented keys from plan_data, and its seeded living_state (updated_by
 *     "plan_build"); a thread an analysis wrote is kept, as is everything else written since
 *   - status draft → pushed (the campaign is live on Meta; see importedPlan.js)
 * Per learning on one of those plans (product_learnings.plan_id):
 *   - projected_metrics → all null, variance → {} (the writer's shape when nothing was projected)
 *   - a final verdict re-judged with today's pickTrigger on the cleaned plan, as of when it was written
 *   - blot_next_recommendation rebuilt from the angles and that verdict, with no variance
 *
 * Usage (vite-node, because it imports the app's own rules):
 *   npx vite-node --config vitest.config.js scripts/clean-imported-plans.mjs            # dry run
 *   npx vite-node --config vitest.config.js scripts/clean-imported-plans.mjs --commit   # write
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { pickTrigger } from "../src/services/analysis/crystallizeLearnings.js";
import { buildNextRecommendation } from "../src/services/analysis/writeProductLearnings.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(
  readFileSync(resolve(__dirname, "..", ".env.local"), "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const idx = line.indexOf("=");
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const commit = process.argv.includes("--commit");

// Everything generateInferredPlan made up. Nothing else ever wrote these keys on an imported plan.
const INVENTED_KEYS = ["assessment", "observed", "targets", "alerts", "recommendations", "predictions", "game_plan", "margin_percent", "aov_cents", "budget_cents", "budget_period"];
const NULL_PROJECTION = {
  projected_conversions: null, projected_roas: null, projected_revenue_cents: null,
  break_even_cpa_cents: null, break_even_roas: null, total_spend_cents: null,
};
const VERDICT_OF = { wrap_up: "complete", early_pause: "complete_early_stop" };

/** PostgREST caps a select at 1000 rows, so page through. */
async function selectAll(table, columns, apply) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await apply(supabase.from(table).select(columns)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

function cleanPlanData(pd = {}) {
  const out = { ...pd, source: "meta_inferred" };
  for (const key of INVENTED_KEYS) delete out[key];
  if (out.living_state?.updated_by === "plan_build") out.living_state = null;
  return out;
}

function cleanLearning(row, cleanedPlan) {
  const final = row.blot_assessment === "complete" || row.blot_assessment === "complete_early_stop";
  const verdict = final ? VERDICT_OF[pickTrigger(cleanedPlan, Date.parse(row.created_at))] : row.blot_assessment;
  return {
    projected_metrics: NULL_PROJECTION,
    variance: {},
    blot_assessment: verdict,
    blot_next_recommendation: buildNextRecommendation(verdict, {}, row.winning_angles || [], row.losing_angles || []),
  };
}

async function main() {
  console.log(commit ? "MODE: --commit (will write)\n" : "MODE: dry run (no writes; pass --commit to write)\n");
  const plans = await selectAll("campaign_plans", "id, user_id, campaign_id, status, plan_data", (q) => q.eq("source", "meta_inferred"));
  console.log(`${plans.length} imported plan(s)\n`);

  let learningCount = 0;
  for (const plan of plans) {
    const plan_data = cleanPlanData(plan.plan_data);
    const dropped = INVENTED_KEYS.filter((k) => k in (plan.plan_data || {}));
    const seedDropped = plan.plan_data?.living_state?.updated_by === "plan_build";
    console.log(`plan ${plan.id} (meta ${plan.campaign_id}): status ${plan.status} → pushed; drop [${dropped.join(", ")}]${seedDropped ? " + seeded living_state" : ""}`);

    const learnings = await selectAll("product_learnings", "id, created_at, blot_assessment, winning_angles, losing_angles, blot_next_recommendation, variance", (q) => q.eq("plan_id", plan.id));
    const cleanedPlan = { ...plan, plan_data };
    const learningPatches = learnings.map((row) => ({ row, patch: cleanLearning(row, cleanedPlan) }));
    for (const { row, patch } of learningPatches) {
      console.log(`  learning ${row.id}: variance ${JSON.stringify(row.variance)} → {}; ${row.blot_assessment} → ${patch.blot_assessment}`);
      console.log(`    advice: "${row.blot_next_recommendation || ""}" → "${patch.blot_next_recommendation}"`);
    }
    learningCount += learnings.length;
    if (!commit) continue;

    const { error } = await supabase.from("campaign_plans").update({ plan_data, status: "pushed" }).eq("id", plan.id);
    if (error) throw new Error(`plan ${plan.id}: ${error.message}`);
    for (const { row, patch } of learningPatches) {
      const { error: lErr } = await supabase.from("product_learnings").update(patch).eq("id", row.id);
      if (lErr) throw new Error(`learning ${row.id}: ${lErr.message}`);
    }
  }
  console.log(`\n${plans.length} plan(s), ${learningCount} learning(s) ${commit ? "cleaned" : "would be cleaned"}.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
