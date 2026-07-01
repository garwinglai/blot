#!/usr/bin/env node
/**
 * reset-ledger-test.mjs — undo an analysis-ledger test run.
 *
 * Resolves (answered/completed/dismissed) ledger rows for a campaign back to 'open' and
 * strips everything the recording wrote — the durable fact, the answer, the monitor note —
 * so the cards are answerable again and the captured facts (e.g. lead_close_rate) stop
 * feeding the economics. Pure ledger reset; it does NOT touch the product record.
 *
 * Usage: node scripts/reset-ledger-test.mjs [campaign_id]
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

const { data, error } = await supabase
  .from("analysis_ledger")
  .update({
    status: "open",
    answer_text: null,
    monitor_note: null,
    is_durable_fact: false,
    fact_key: null,
    fact_value: null,
    fact_unit: null,
    resolved_at: null,
  })
  .eq("campaign_id", CAMPAIGN_ID)
  .in("status", ["answered", "completed", "dismissed"])
  .select("id, kind, title, status");

if (error) {
  console.error("Failed:", error.message);
  process.exit(1);
}
console.log(`Reset ${data.length} ledger row(s) on campaign ${CAMPAIGN_ID} back to open (durable facts cleared):`);
for (const r of data) console.log(`  - [${r.kind}] ${r.title}`);
process.exit(0);
