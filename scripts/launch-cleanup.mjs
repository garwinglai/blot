#!/usr/bin/env node
/**
 * launch-cleanup.mjs — pre-launch wipe, executed with the service key.
 *
 * Mirrors scripts/launch-cleanup.sql exactly (same tables, same order). That
 * file is the readable spec; this is the runner, because the Supabase MCP is
 * read-only and the Management API token is expired.
 *
 * KEEPS: waitlist, newsletter, team@blot.dev's auth row + user_profiles +
 *        user_credits + payments + credit_ledger + user_integrations,
 *        processed_stripe_events, billing_migrations.
 * DELETES: every table below, plus one named signup account entirely (its rows
 *        go via auth.users ON DELETE CASCADE).
 *
 * The account to purge is passed in rather than hardcoded, so a real user's
 * address never lands in git history:
 *
 *   PURGE_USER_ID=<uuid> node scripts/launch-cleanup.mjs            # dry run
 *   PURGE_USER_ID=<uuid> node scripts/launch-cleanup.mjs --execute
 *
 * Omit PURGE_USER_ID to clean the tables without deleting any account.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const EXECUTE = process.argv.includes("--execute");
const PURGE_USER_ID = process.env.PURGE_USER_ID || null;

const __dirname = dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(
  readFileSync(resolve(__dirname, "..", ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});

// [table, primary-key column]. Order respects the NO ACTION foreign keys:
// plan_checkpoints + product_learnings before campaign_plans/products,
// creative children before campaign_plans, everything before business_profiles.
const PLAN = [
  ["plan_checkpoints", "id"],
  ["product_learnings", "id"],
  ["creative_cohort_drafts", "id"],
  // Ads and what ran on Meta (2026-10-29). Versions before the ads they name, both before
  // the ad rows; the old launch copy (creative_experiments, generated_ads) was dropped.
  ["meta_ad_versions", "id"],
  ["meta_ads", "id"],
  ["ad_creatives", "id"],
  ["canvas_sessions", "id"],
  ["campaign_plans", "id"],
  ["campaigns", "id"],
  ["analysis_ledger", "id"],
  ["campaign_metrics_daily", "id"],
  ["campaign_metrics_breakdowns", "id"],
  ["campaign_funnel_daily", "id"],
  ["campaign_health_scores", "id"],
  ["diagnosis_results", "id"],
  ["decision_log", "id"],
  ["lifecycle_actions", "id"],
  ["test_evaluations", "id"],
  ["pixel_health_snapshots", "id"],
  ["shopify_orders_daily", "id"],
  ["customer_lists", "id"],
  ["notifications", "id"],
  ["conversations", "id"], // chat_messages cascades
  ["assets", "id"],
  ["saved_competitor_ads", "id"],
  ["product_reviews", "id"],
  ["products", "id"],
  ["business_economics", "id"],
  ["branding", "id"],
  ["business_profiles", "id"],
  ["testimonials", "id"],
  ["feedback", "id"],
  ["funnel_estimate_cache", "cache_key"],
  ["benchmark_research_cache", "cache_key"],
  ["platform_benchmarks", "id"],
  ["cron_metrics", "id"],
  ["event_logs", "id"],
];

const count = async (t) => (await db.from(t).select("*", { count: "exact", head: true })).count ?? 0;

let failed = false;

for (const [table, pk] of PLAN) {
  const before = await count(table);
  if (!EXECUTE) { console.log(`  ${String(before).padStart(5)}  ${table}`); continue; }
  if (before === 0) { console.log(`  ${"—".padStart(5)}  ${table} (already empty)`); continue; }

  const { error } = await db.from(table).delete().not(pk, "is", null);
  const after = await count(table);
  if (error || after > 0) {
    failed = true;
    console.error(`  FAIL   ${table}: ${error?.message ?? `${after} rows remain`}`);
  } else {
    console.log(`  ${String(before).padStart(5)}→0  ${table}`);
  }
}

if (EXECUTE && PURGE_USER_ID) {
  const { error } = await db.auth.admin.deleteUser(PURGE_USER_ID);
  if (error) { failed = true; console.error(`  FAIL   auth.users(${PURGE_USER_ID}): ${error.message}`); }
  else console.log(`      1→0  auth.users (${PURGE_USER_ID}, cascaded)`);
} else if (EXECUTE) {
  console.log(`      —    auth.users (no PURGE_USER_ID set, no account deleted)`);
}

// ---------------------------------------------------------------------------
// Guard: the keepers must be untouched.
// ---------------------------------------------------------------------------
// Snapshot from the 2026-08-09 launch run. These are deliberately hardcoded:
// the point is to fail loudly if a delete reaches further than intended. Re-take
// the counts before reusing this script, or the guard will fire on stale numbers.
const EXPECT = {
  waitlist: 125, newsletter: 2, payments: 17, credit_ledger: 2938,
  user_integrations: 4, processed_stripe_events: 66, user_credits: 1, user_profiles: 1,
};

console.log(`\n${EXECUTE ? "Verifying keepers" : "Keepers (unchanged by dry run)"}:`);
for (const [table, want] of Object.entries(EXPECT)) {
  const got = await count(table);
  const ok = !EXECUTE || got === want;
  if (!ok) failed = true;
  console.log(`  ${ok ? "ok " : "BAD"}  ${table}: ${got}${ok ? "" : ` (expected ${want})`}`);
}

const { data: users } = await db.auth.admin.listUsers({ perPage: 100 });
const emails = (users?.users ?? []).map((u) => u.email);
console.log(`  ${emails.length === 1 && emails[0] === "team@blot.dev" ? "ok " : "BAD"}  auth.users: ${emails.join(", ") || "none"}`);
if (EXECUTE && !(emails.length === 1 && emails[0] === "team@blot.dev")) failed = true;

console.log(EXECUTE ? (failed ? "\nCOMPLETED WITH ERRORS" : "\nClean.") : "\nDRY RUN. Re-run with --execute.");
process.exit(failed ? 1 : 0);
