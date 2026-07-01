#!/usr/bin/env node
/**
 * flip-ledger-question.mjs — dev helper for testing the analysis ledger.
 *
 * Re-opens a DISMISSED close-rate question on the dogfood lead campaign so the
 * durable-fact → economics path is testable from the UI again (the analyzer won't
 * re-pitch a dismissed item on its own). Reversible: it only flips status back to 'open'.
 *
 * Usage: node scripts/flip-ledger-question.mjs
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
  .update({ status: "open", resolved_at: null })
  .eq("campaign_id", CAMPAIGN_ID)
  .eq("kind", "question")
  .eq("status", "dismissed")
  .select("id, title, status, kind");

if (error) {
  console.error("Failed:", error.message);
  process.exit(1);
}
console.log(`Re-opened ${data.length} question(s) on campaign ${CAMPAIGN_ID}:`);
for (const r of data) console.log(`  - ${r.title} → ${r.status}`);
process.exit(0);
