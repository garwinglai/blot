#!/usr/bin/env node
/**
 * reset-revenue-metrics.mjs — zero the /admin/revenue and /admin/cogs
 * dashboards before launch. Every dollar in them came from test accounts.
 *
 * /admin/revenue reads:
 *   net revenue = SUM(payments.amount_usd - payments.refunded_usd)
 *   ai cost     = SUM(credit_ledger.est_cost_usd) WHERE reason = 'debit'
 * /admin/cogs reads the same credit_ledger debit rows, grouped by month+provider.
 *
 * So clearing `payments` and `credit_ledger` takes both dashboards to $0.
 *
 * DOES NOT TOUCH:
 *   user_credits            — team@blot.dev keeps its credit balance. The balance
 *                             lives in user_credits.balance; credit_ledger is only
 *                             the audit trail, so dropping it costs no credits.
 *   processed_stripe_events — webhook idempotency. Dropping these would let old
 *                             Stripe events replay and re-grant credits.
 *   Stripe itself           — remains the real record of the $1352 gross / $396
 *                             refunded. This only clears our local mirror.
 *
 * Usage:
 *   node scripts/reset-revenue-metrics.mjs            # dry run
 *   node scripts/reset-revenue-metrics.mjs --execute
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const EXECUTE = process.argv.includes("--execute");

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

// Page through: PostgREST caps a single select at 1000 rows, which would make
// the "before" totals silently understate exactly the way /admin/revenue does.
const sumAll = async (table, cols, apply = (q) => q) => {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await apply(db.from(table).select(cols)).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
};

const payments = await sumAll("payments", "amount_usd, refunded_usd");
const debits = await sumAll("credit_ledger", "est_cost_usd", (q) => q.eq("reason", "debit"));
const { count: ledgerTotal } = await db.from("credit_ledger").select("*", { count: "exact", head: true });

const num = (v) => Number(v ?? 0);
const gross = payments.reduce((s, p) => s + num(p.amount_usd), 0);
const refunded = payments.reduce((s, p) => s + num(p.refunded_usd), 0);
const aiCost = debits.reduce((s, r) => s + num(r.est_cost_usd), 0);

console.log("Before:");
console.log(`  net revenue   $${(gross - refunded).toFixed(2)}  (gross $${gross.toFixed(2)} - refunded $${refunded.toFixed(2)}, ${payments.length} rows)`);
console.log(`  ai cost       $${aiCost.toFixed(2)}  (${debits.length} debit rows of ${ledgerTotal} ledger rows)`);

const { data: creditsBefore } = await db.from("user_credits").select("user_id, plan, balance, subscription_balance");
for (const c of creditsBefore ?? []) {
  console.log(`  credits       ${c.balance + c.subscription_balance} (${c.plan}) — preserved`);
}

if (!EXECUTE) {
  console.log("\nDRY RUN. Re-run with --execute.");
  process.exit(0);
}

for (const [table, pk] of [["payments", "id"], ["credit_ledger", "id"]]) {
  const { error } = await db.from(table).delete().not(pk, "is", null);
  if (error) { console.error(`FAIL ${table}: ${error.message}`); process.exit(1); }
}

// Verify against the same reads the dashboards perform.
const after = {
  payments: (await db.from("payments").select("*", { count: "exact", head: true })).count,
  ledger: (await db.from("credit_ledger").select("*", { count: "exact", head: true })).count,
  stripeEvents: (await db.from("processed_stripe_events").select("*", { count: "exact", head: true })).count,
};
const { data: creditsAfter } = await db.from("user_credits").select("user_id, plan, balance, subscription_balance");

console.log("\nAfter:");
console.log(`  net revenue   $0.00  (${after.payments} payment rows)`);
console.log(`  ai cost       $0.00  (${after.ledger} ledger rows)`);
console.log(`  stripe events ${after.stripeEvents}  (kept — replay protection)`);
for (const c of creditsAfter ?? []) {
  console.log(`  credits       ${c.balance + c.subscription_balance} (${c.plan}) — intact`);
}

const ok = after.payments === 0 && after.ledger === 0 && after.stripeEvents === 66
  && (creditsAfter ?? []).every((c) => c.balance + c.subscription_balance > 0);
console.log(ok ? "\nBoth dashboards now read $0." : "\nUNEXPECTED STATE — check the numbers above.");
process.exit(ok ? 0 : 1);
