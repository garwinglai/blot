#!/usr/bin/env node
/**
 * audit-strategy.mjs — grade the strategy a real campaign ended up with.
 *
 * ## ⚠️ WHY THIS EXISTS
 *
 * Nothing has ever measured whether Blot's planning decisions were honestly made. The
 * eval suite grades the analyzer, and `runPlanEval` grades the profile fixture against
 * itself — its own header says "We treat the profile as the unit under test", so it
 * validates that a hand-written fixture is internally consistent, which tests the
 * fixture. Planning could not be graded because its decisions had no single home.
 *
 * They do now. Every field on `conversations.metadata.campaign_strategy` has a real
 * writer, each carrying a status (how firm) and a source (whose idea). That turns a
 * whole class of defect — "a decision was recorded as firmer than it was" — from
 * invisible into arithmetic. See src/lib/ads/strategy/auditStrategy.js.
 *
 * Pairs with live-chat.mjs: drive a real campaign from the CLI, then grade what it
 * decided. Read-only — it never writes.
 *
 * ⚠️ RUN IT THROUGH THE SCRIPTS VITE CONFIG. This imports app modules by their `@/`
 * alias, and the repo has no "type": "module", so a bare `node scripts/…` cannot take
 * named imports from src at all. `npm run audit:strategy` wraps it.
 *
 * Usage:
 *   npm run audit:strategy -- --conversation <id>
 *   npm run audit:strategy                         ← the latest conversation
 *   npm run audit:strategy -- --all                ← the last 25
 */

import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { auditStrategy } from "@/lib/ads/strategy/auditStrategy";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";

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
  /**
   * ⚠️ EMAILS LIVE IN auth.users, WHICH POSTGREST CANNOT SELECT. There is no public
   * `users` table to join — live-chat.mjs goes through the auth admin API for the same
   * reason, and so does this.
   */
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

let auditedAny = false;
for (const row of rows) {
  /**
   * ⚠️ THROUGH THE LEGACY ADAPTER, not the raw key. A conversation from before the
   * writers existed holds its strategy in the OLD metadata keys, and grading only the
   * new document would score every one of them as "no strategy at all" — which would
   * make the audit look catastrophic for exactly the runs worth comparing against.
   */
  const productId = row.metadata?.active_product_id
    || row.metadata?.campaign_strategy?.product_id
    || null;
  const doc = readStrategyWithLegacy({ metadata: row.metadata }, { productId });
  if (!doc) {
    if (CONVERSATION) console.log(`\n● ${row.id} — no strategy of any kind on this conversation.`);
    continue;
  }
  auditedAny = true;

  const { findings, summary } = auditStrategy(doc);
  const when = String(row.created_at).slice(0, 16).replace("T", " ");
  console.log(`\n● ${row.id}  ·  ${when}${doc.projected ? "  ·  (legacy keys only)" : ""}`);
  for (const f of findings) {
    console.log(`  ${ICON[f.passed]} [${f.severity}] ${f.name}`);
    console.log(`      ${f.reason}`);
  }
  console.log(`  → ${summary.passed}/${summary.total} passed, ${summary.critical_failures} critical`);
}

if (!auditedAny) {
  console.log(`\nNo conversation carried a strategy. Drive one with live-chat.mjs first.`);
}
