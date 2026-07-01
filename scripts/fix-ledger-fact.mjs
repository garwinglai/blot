#!/usr/bin/env node
/**
 * fix-ledger-fact.mjs — one-off: correct a durable money fact that was double-scaled
 * ($250 saved as $25,000 = 2,500,000 cents instead of 25,000). Divides the stored cents
 * value by 100 for the named row so the answered card keeps its value, corrected.
 *
 * Usage: node scripts/fix-ledger-fact.mjs <campaign_id> <fact_key>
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
const FACT_KEY = process.argv[3] || "avg_sale_value_cents";

const { data: rows, error: readErr } = await supabase
  .from("analysis_ledger")
  .select("id, fact_value, answer_text")
  .eq("campaign_id", CAMPAIGN_ID)
  .eq("fact_key", FACT_KEY)
  .eq("is_durable_fact", true);
if (readErr) { console.error("read failed:", readErr.message); process.exit(1); }
if (!rows?.length) { console.log("No matching durable fact rows."); process.exit(0); }

for (const r of rows) {
  const corrected = Math.round(Number(r.fact_value) / 100);
  const { error } = await supabase
    .from("analysis_ledger")
    .update({ fact_value: corrected })
    .eq("id", r.id);
  if (error) { console.error(`update ${r.id} failed:`, error.message); continue; }
  console.log(`Corrected ${FACT_KEY}: ${r.fact_value} → ${corrected} cents ($${(corrected / 100).toFixed(2)})  [${r.answer_text || ""}]`);
}
process.exit(0);
