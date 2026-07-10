#!/usr/bin/env node
/**
 * seed-notifications-test.mjs — seed severe-warning notifications for dogfooding.
 *
 * Notifications are severe-only now (BLOT-NOTIFICATIONS-CUT.md). This inserts one
 * of each surviving shape so the notification -> chat flow can be clicked through:
 *   - plan_watch / dormant        (campaign-pinned, carries trigger_key + observed)
 *   - plan_watch / no_conversions (campaign-pinned, carries trigger_key + observed)
 *   - meta_webhook / ad rejected  (critical, campaign-pinned)
 *   - diagnosis / connection expired (critical, NO campaign — tests the plain path)
 *
 * Each is tagged metadata.seeded=true so a re-run wipes the last batch first
 * (idempotent). Click each in the bell and verify: chat opens on the campaign,
 * reads naturally, and for the plan_watch ones Blot names the exact condition
 * (the [NOTIFICATION CONTEXT] Condition line = trigger_key + observed).
 *
 * Usage: node scripts/seed-notifications-test.mjs [meta_campaign_id]
 *        node scripts/seed-notifications-test.mjs --clean   (remove seeds only)
 *        DOGFOOD_EMAIL=someone@blot.dev node scripts/seed-notifications-test.mjs
 * Needs SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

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

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const CLEAN_ONLY = process.argv.includes("--clean");
const ARG_CAMPAIGN_ID = process.argv.find((a) => /^\d+$/.test(a)) || null;
const DOGFOOD_EMAIL = env.DOGFOOD_EMAIL || process.env.DOGFOOD_EMAIL || "garwing@blot.dev";

// Resolve the dogfood user by email so we never seed the wrong account (the same
// meta_campaign_id can exist across users). auth.admin needs the service role key.
const { data: userPage, error: userErr } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (userErr) { console.error("user lookup failed:", userErr.message); process.exit(1); }
const dogfoodUser = (userPage?.users || []).find((u) => u.email === DOGFOOD_EMAIL);
if (!dogfoodUser) { console.error(`No user found for email ${DOGFOOD_EMAIL}. Pass DOGFOOD_EMAIL=...`); process.exit(1); }
const userId = dogfoodUser.id;

// Pick the campaign to pin: the passed id if given, else the user's most recent
// campaign that's actually in Meta. Scoped to this user + limit(1) so dupes are fine.
let campQuery = supabase
  .from("campaigns")
  .select("meta_campaign_id, name")
  .eq("user_id", userId)
  .not("meta_campaign_id", "is", null)
  .order("created_at", { ascending: false })
  .limit(1);
if (ARG_CAMPAIGN_ID) campQuery = campQuery.eq("meta_campaign_id", ARG_CAMPAIGN_ID);
const { data: campRows, error: campErr } = await campQuery;
if (campErr) { console.error("campaign lookup failed:", campErr.message); process.exit(1); }
if (!campRows?.length) { console.error(`No live campaign found for ${DOGFOOD_EMAIL}${ARG_CAMPAIGN_ID ? ` (id ${ARG_CAMPAIGN_ID})` : ""}.`); process.exit(1); }
const CAMPAIGN_ID = campRows[0].meta_campaign_id;
const campaignName = campRows[0].name || "your campaign";

// Resolve a plan_id for the plan_watch metadata (best-effort; the flow works without it).
const { data: plan } = await supabase
  .from("campaign_plans")
  .select("id")
  .eq("campaign_id", CAMPAIGN_ID)
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();
const planId = plan?.id || null;

// Always clear the last seeded batch first so re-runs don't stack.
const { error: delErr } = await supabase
  .from("notifications")
  .delete()
  .eq("user_id", userId)
  .contains("metadata", { seeded: true });
if (delErr) { console.error("cleanup failed:", delErr.message); process.exit(1); }

if (CLEAN_ONLY) {
  console.log(`Cleaned seeded notifications for user ${userId}.`);
  process.exit(0);
}

const rows = [
  {
    user_id: userId,
    campaign_id: CAMPAIGN_ID,
    type: "plan_watch",
    title: "Your campaign stopped delivering",
    body: "No delivery in 3 days. Check the budget, schedule, and Meta account status.",
    is_critical: false,
    metadata: { seeded: true, plan_id: planId, trigger_key: "dormant", observed: 3, campaign_name: campaignName },
  },
  {
    user_id: userId,
    campaign_id: CAMPAIGN_ID,
    type: "plan_watch",
    title: "Spending with no conversions yet",
    body: "Spent $150 with no results yet. Check the pixel is firing and the landing page converts before spending more.",
    is_critical: false,
    metadata: { seeded: true, plan_id: planId, trigger_key: "no_conversions", observed: 15000, campaign_name: campaignName },
  },
  {
    user_id: userId,
    campaign_id: CAMPAIGN_ID,
    type: "meta_webhook",
    title: "Ad rejected by Meta",
    body: `An ad in "${campaignName}" was rejected by Meta review. Open the campaign to see the reason and fix or replace it.`,
    is_critical: true,
    metadata: { seeded: true, campaign_name: campaignName },
  },
  {
    user_id: userId,
    campaign_id: null,
    type: "diagnosis",
    title: "Meta connection expired",
    body: "Your Meta access has expired and campaigns are no longer syncing. Reconnect in Settings to resume, or chat with Blot for help.",
    is_critical: true,
    metadata: { seeded: true },
  },
];

const { data: inserted, error: insErr } = await supabase
  .from("notifications")
  .insert(rows)
  .select("id, type, title, campaign_id");
if (insErr) { console.error("insert failed:", insErr.message); process.exit(1); }

console.log(`Seeded ${inserted.length} notification(s) for user ${userId} (campaign ${CAMPAIGN_ID} — "${campaignName}"):`);
for (const n of inserted) console.log(`  - [${n.type}] ${n.title}${n.campaign_id ? "" : "  (no campaign — plain chat path)"}`);
console.log(`\nOpen the app, click each in the bell, and verify chat opens with context.`);
console.log(`Remove them with: node scripts/seed-notifications-test.mjs --clean`);
process.exit(0);
