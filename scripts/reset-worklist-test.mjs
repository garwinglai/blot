#!/usr/bin/env node
/**
 * reset-worklist-test.mjs — reset a campaign's persistent worklist for dogfooding.
 *
 * Puts the on-demand board back to an actionable state so the Next / Not now / Ask Blot
 * buttons can be re-tested: resolved MOVES (executed / dismissed / cleared) go back to
 * pending, resolved LEDGER items (answered / completed / dismissed / cleared) go back to
 * open, and every resolution field is cleared (durable facts too). Inert `expired` rows from
 * the old wipe-and-replace model are left untouched.
 *
 * Usage: node scripts/reset-worklist-test.mjs [campaign_id]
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
const CAMPAIGN_ID = process.argv[2] || "120232836534350214";

// Moves → pending, clear execution + resolution.
const { data: moves, error: moveErr } = await supabase
  .from("lifecycle_actions")
  .update({ status: "pending", executed_at: null, resolved_at: null, resolution_reason: null })
  .eq("campaign_id", CAMPAIGN_ID)
  .eq("signal_data->>source", "on_demand_report")
  .in("status", ["executed", "dismissed", "cleared"])
  .select("id, action_type");
if (moveErr) { console.error("moves reset failed:", moveErr.message); process.exit(1); }

// Ledger → open, clear the answer, monitor note, resolution, and any captured durable fact.
const { data: ledger, error: ledgerErr } = await supabase
  .from("analysis_ledger")
  .update({
    status: "open",
    answer_text: null,
    monitor_note: null,
    resolved_at: null,
    resolution_reason: null,
    is_durable_fact: false,
    fact_key: null,
    fact_value: null,
    fact_unit: null,
  })
  .eq("campaign_id", CAMPAIGN_ID)
  .in("status", ["answered", "completed", "dismissed", "cleared"])
  .select("id, title, kind");
if (ledgerErr) { console.error("ledger reset failed:", ledgerErr.message); process.exit(1); }

console.log(`Reset worklist on campaign ${CAMPAIGN_ID}:`);
console.log(`  ${moves.length} move(s) → pending: ${moves.map((m) => m.action_type).join(", ") || "(none)"}`);
console.log(`  ${ledger.length} ledger item(s) → open:`);
for (const l of ledger) console.log(`    - [${l.kind}] ${l.title}`);
process.exit(0);
