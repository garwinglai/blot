#!/usr/bin/env node
/**
 * reset-push.mjs — un-launch ONE plan so it can be pushed to Meta again.
 *
 * For the case where the campaign was deleted (or archived) on Meta's side and
 * Blot still believes it is live. Push refuses a plan whose status is "pushed"
 * ("This plan is already live on Meta"), which is correct — double-pushing a
 * live campaign is the thing that guard exists to stop. It just has no idea the
 * campaign stopped existing.
 *
 * ⚠️ IT CLEARS THE LINK, NOT THE WORK. The plan, its creatives, its copy and its
 * images are untouched. Only the four things the push itself wrote come off:
 * the plan's launched status, the campaign row's Meta id, and the per-ad Meta
 * ids. Everything else is what the owner built, and a reset that deletes their
 * work to fix a status field is not a reset.
 *
 * ⚠️ IT WILL NOT TOUCH A CAMPAIGN THAT STILL EXISTS ON META. Run with --check
 * (the default) and it reports what it WOULD do and stops. --apply performs it.
 * A dry run first is not politeness here: if the Meta campaign is actually alive,
 * clearing the link orphans it — it keeps spending, and Blot can no longer see
 * it, pause it, or report on it.
 *
 * Usage:
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/reset-push.mjs -- --plan <id>
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/reset-push.mjs -- --plan <id> --apply
 */

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const die = (m) => { console.error(`\n✗ ${m}\n`); process.exit(1); };

const PLAN_ID = arg("plan");
const APPLY = has("apply");
if (!PLAN_ID) die("Pass --plan <plan_id>.");

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

const { data: plan, error: planErr } = await sb
  .from("campaign_plans")
  .select("id, status, campaign_entity_id, campaign_entity_ids, plan_data, user_id")
  .eq("id", PLAN_ID).maybeSingle();
if (planErr) die(`Could not read the plan: ${planErr.message}`);
if (!plan) die(`No plan ${PLAN_ID}.`);

// The campaign row this plan launched into. push.js writes the Meta id here.
const entityId = plan.campaign_entity_id
  || (Array.isArray(plan.campaign_entity_ids) ? plan.campaign_entity_ids[0]?.id : null);
const { data: campaign } = entityId
  ? await sb.from("campaigns").select("id, name, status, meta_campaign_id, pushed_at, went_live_at").eq("id", entityId).maybeSingle()
  : { data: null };

// Every Meta ad this plan's launch recorded (meta_ads; their versions go with them).
const { data: ads } = await sb.from("meta_ads").select("id, meta_ad_id").eq("plan_id", PLAN_ID);
const liveAds = ads || [];

console.log(`\nPlan       ${PLAN_ID}`);
console.log(`  status         ${plan.status}`);
console.log(`  launch_date    ${plan.plan_data?.game_plan?.launch_date || "—"}`);
console.log(`Campaign   ${campaign?.id || "(none linked)"}`);
if (campaign) {
  console.log(`  name           ${campaign.name}`);
  console.log(`  status         ${campaign.status}`);
  console.log(`  meta id        ${campaign.meta_campaign_id || "—"}`);
  console.log(`  went live      ${campaign.went_live_at || "never"}`);
}
console.log(`Ads with a Meta id  ${liveAds.length}`);

/**
 * ⚠️ NEVER RESET A CAMPAIGN THAT ACTUALLY RAN. went_live_at means real money
 * moved through it, and clearing the link would strand the spend: the metrics
 * ledger, the analyzer and every learning pass reach the campaign THROUGH this
 * row. A re-push would then create a second Meta campaign competing with the
 * first, on the same audience, out of the same budget.
 */
if (campaign?.went_live_at) {
  die(`That campaign went live at ${campaign.went_live_at}. Resetting it would strand its spend `
    + `and a re-push would create a second campaign beside it. Pause or delete it in Meta and `
    + `start a new plan instead.`);
}
if (plan.status !== "pushed" && !campaign?.meta_campaign_id && liveAds.length === 0) {
  console.log("\n✓ Nothing to reset — this plan is not linked to anything on Meta.\n");
  process.exit(0);
}

const gamePlan = { ...(plan.plan_data?.game_plan || {}) };
delete gamePlan.launch_date;

console.log("\nWould change:");
console.log(`  campaign_plans.status        ${plan.status} → draft`);
console.log(`  plan_data.game_plan.launch_date  cleared`);
if (campaign) {
  console.log(`  campaigns.meta_campaign_id   ${campaign.meta_campaign_id} → null`);
  console.log(`  campaigns.status             ${campaign.status} → planning`);
  console.log(`  campaigns.pushed_at          cleared`);
}
console.log(`  meta_ads                     ${liveAds.length} record(s) removed, with their versions`);
console.log(`  ad_creatives                 launch-time versions an edit replaced, removed`);
console.log("\nUntouched: the plan itself, every current draft ad, all copy, all images.");

if (!APPLY) {
  console.log("\nDry run. Re-run with --apply to perform it.\n");
  process.exit(0);
}

const fail = (what, e) => { if (e) die(`${what} failed: ${e.message}`); };

const { error: e1 } = await sb.from("campaign_plans").update({
  status: "draft",
  plan_data: { ...plan.plan_data, game_plan: gamePlan },
  updated_at: new Date().toISOString(),
}).eq("id", PLAN_ID);
fail("Plan update", e1);

if (campaign) {
  const { error: e2 } = await sb.from("campaigns").update({
    meta_campaign_id: null, status: "planning", pushed_at: null,
  }).eq("id", campaign.id);
  fail("Campaign update", e2);
}

if (liveAds.length) {
  const { error: e3 } = await sb.from("meta_ads").delete().eq("plan_id", PLAN_ID);
  fail("Meta ad records", e3);
}
const { error: e4 } = await sb.from("ad_creatives").delete().eq("plan_id", PLAN_ID).not("superseded_at", "is", null);
fail("Replaced versions", e4);

console.log("\n✓ Reset. The plan is a draft again and can be pushed.\n");
