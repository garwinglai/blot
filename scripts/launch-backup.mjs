#!/usr/bin/env node
/**
 * launch-backup.mjs — dump every public table + auth users + storage manifest
 * to JSON before the pre-launch wipe. Run this first, always.
 *
 * Usage: node scripts/launch-backup.mjs [outDir]
 * Needs SUPABASE_SECRET_KEY + NEXT_PUBLIC_SUPABASE_URL in .env.local.
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { createClient } from "@supabase/supabase-js";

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

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY;
if (!url || !key) { console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY"); process.exit(1); }

const db = createClient(url, key, { auth: { persistSession: false } });
const outDir = process.argv[2] || resolve(__dirname, "..", ".backup-prelaunch");
mkdirSync(outDir, { recursive: true });

const TABLES = [
  "waitlist", "newsletter", "user_profiles", "user_credits", "payments", "credit_ledger",
  "processed_stripe_events", "billing_migrations", "referrals", "user_integrations",
  "business_profiles", "business_economics", "branding", "products", "product_reviews",
  "conversations", "chat_messages", "assets", "campaigns", "campaign_plans",
  "creative_cohort_drafts", "ad_creatives", "meta_ads", "meta_ad_versions", "canvas_sessions", "saved_competitor_ads",
  "campaign_metrics_daily", "campaign_metrics_breakdowns", "campaign_funnel_daily",
  "campaign_health_scores", "diagnosis_results", "decision_log", "lifecycle_actions",
  "analysis_ledger", "test_evaluations", "plan_checkpoints", "product_learnings",
  "pixel_health_snapshots", "shopify_orders_daily", "customer_lists", "notifications",
  "feedback", "testimonials", "event_logs", "cron_metrics", "platform_benchmarks",
  "funnel_estimate_cache", "benchmark_research_cache",
];

const PAGE = 1000;
const summary = {};

for (const table of TABLES) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from(table).select("*").range(from, from + PAGE - 1);
    if (error) { console.error(`  ! ${table}: ${error.message}`); break; }
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  writeFileSync(join(outDir, `${table}.json`), JSON.stringify(rows, null, 2));
  summary[table] = rows.length;
  console.log(`  ${String(rows.length).padStart(5)}  ${table}`);
}

// auth users
const { data: authData, error: authErr } = await db.auth.admin.listUsers({ perPage: 1000 });
if (authErr) console.error(`  ! auth.users: ${authErr.message}`);
else {
  writeFileSync(join(outDir, "auth_users.json"), JSON.stringify(authData.users, null, 2));
  summary["auth.users"] = authData.users.length;
  console.log(`  ${String(authData.users.length).padStart(5)}  auth.users`);
}

// storage manifest (paths only, not the bytes)
const manifest = {};
for (const bucket of ["assets", "ads", "creatives", "videos"]) {
  const paths = [];
  const walk = async (prefix) => {
    for (let off = 0; ; off += 100) {
      const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 100, offset: off });
      if (error || !data) break;
      for (const item of data) {
        const p = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null) await walk(p); else paths.push(p);
      }
      if (data.length < 100) break;
    }
  };
  await walk("");
  manifest[bucket] = paths;
  console.log(`  ${String(paths.length).padStart(5)}  storage/${bucket}`);
}
writeFileSync(join(outDir, "storage_manifest.json"), JSON.stringify(manifest, null, 2));

writeFileSync(join(outDir, "_summary.json"), JSON.stringify(summary, null, 2));
console.log(`\nBackup written to ${outDir}`);
