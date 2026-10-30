#!/usr/bin/env node
/**
 * audit-strategy.mjs: grade the campaign a conversation planned and built.
 *
 * Reads the saved research, strategy, approved creatives, the built plan and its ads,
 * and checks them against each other (see src/lib/ads/campaignFlow/auditCampaignFlow.js).
 * Pairs with live-chat.mjs: drive a campaign from the CLI, then grade it. Read-only.
 *
 * Run through the scripts vite config so `@/` imports resolve: `npm run audit:strategy`.
 *
 * Usage:
 *   npm run audit:strategy -- --conversation <id>
 *   npm run audit:strategy                         (the latest conversation)
 *   npm run audit:strategy -- --all                (the last 25)
 */

import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { loadDraftsForPlans } from "@/lib/ads/cohortDraft/draftStore";
import { auditCampaignFlow } from "@/lib/ads/campaignFlow/auditCampaignFlow";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const flag = (n) => args.includes(`--${n}`);
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

const CONVERSATION = opt("conversation", null);
const EMAIL = opt("email", "garwing@blot.dev");
const LIMIT = Number(opt("limit", flag("all") ? 25 : 1));

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
);

async function conversations() {
  if (CONVERSATION) {
    const { data, error } = await admin
      .from("conversations")
      .select("id, created_at, metadata")
      .eq("id", CONVERSATION)
      .maybeSingle();
    if (error) die(error.message);
    if (!data) die(`no conversation ${CONVERSATION}`);
    return [data];
  }
  // Emails live in auth.users, which PostgREST cannot select, so go through the admin API.
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listErr) die(`listUsers: ${listErr.message}`);
  const user = (list?.users || []).find((u) => u.email === EMAIL);
  if (!user) die(`no user ${EMAIL}`);
  const { data, error } = await admin
    .from("conversations")
    .select("id, created_at, metadata")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) die(error.message);
  return data || [];
}

const ICON = { true: "✓", false: "✗" };
const rows = await conversations();
if (!rows.length) die("nothing to audit");

async function turnData(row) {
  const planId = row.metadata?.active_plan_id || null;
  const [{ data: messages }, plan, cohort] = await Promise.all([
    admin.from("chat_messages").select("role, content, created_at").eq("conversation_id", row.id).order("created_at"),
    planId ? admin.from("campaign_plans").select("plan_data").eq("id", planId).maybeSingle() : { data: null },
    planId ? loadDraftsForPlans(admin, null, [planId]).then((d) => d[0] || null) : null,
  ]);
  return {
    metadata: row.metadata,
    userMessages: (messages || []).filter((m) => m.role === "user").map((m) => m.content || ""),
    blotMessages: (messages || []).filter((m) => m.role === "assistant").map((m) => m.content || ""),
    planData: plan?.data?.plan_data || null,
    creatives: cohort?.creatives || null,
  };
}

let auditedAny = false;
for (const row of rows) {
  if (!row.metadata?.campaign_research && !row.metadata?.campaign_strategy) {
    if (CONVERSATION) console.log(`\n● ${row.id}: no campaign research or strategy on this conversation.`);
    continue;
  }
  auditedAny = true;
  const { findings, summary } = auditCampaignFlow(await turnData(row));
  const when = String(row.created_at).slice(0, 16).replace("T", " ");
  console.log(`\n● ${row.id}  ·  ${when}`);
  for (const f of findings) {
    console.log(`  ${ICON[f.passed]} [${f.severity}] ${f.name}`);
    console.log(`      ${f.reason}`);
  }
  console.log(`  → ${summary.passed}/${summary.total} passed, ${summary.critical_failures} critical`);
}

if (!auditedAny) {
  console.log(`\nNo conversation carried a campaign. Drive one with live-chat.mjs first.`);
}
