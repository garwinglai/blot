#!/usr/bin/env node
/**
 * delete-seeded-learnings.mjs
 *
 * One-off cleanup: remove the FAKE product_learnings rows seeded to test the
 * prior-knowledge read-back (campaign_id = 'seed-prior-knowledge-test'). Now
 * that capture + read-back are dogfood-verified, these rows actively distort
 * budget verdicts (they projected a fictional $9.10 CPA at high confidence for
 * every Ellie Pad plan). Deletes ONLY rows carrying the seed tag — real
 * learnings can't match it.
 *
 * Usage:
 *   node scripts/delete-seeded-learnings.mjs           # dry run
 *   node scripts/delete-seeded-learnings.mjs --commit  # actually delete
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "..", ".env.local");
const env = Object.fromEntries(
  readFileSync(envPath, "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const idx = line.indexOf("=");
      return [line.slice(0, idx).trim(), line.slice(idx + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SEED_TAG = "seed-prior-knowledge-test";
const commit = process.argv.includes("--commit");

async function main() {
  console.log(commit ? "MODE: --commit (will delete)\n" : "MODE: dry run (no writes — pass --commit to delete)\n");

  const { data: rows, error } = await supabase
    .from("product_learnings")
    .select("id, product_id, campaign_id, created_at")
    .eq("campaign_id", SEED_TAG);
  if (error) {
    console.error("Lookup failed:", error.message);
    process.exit(1);
  }
  if (!rows?.length) {
    console.log("No seeded rows found — nothing to do.");
    return;
  }

  for (const r of rows) {
    console.log(`✓ seeded row ${r.id} (product ${r.product_id}, created ${r.created_at})`);
  }

  if (!commit) {
    console.log(`\nDry run complete — ${rows.length} row(s) would be deleted. Re-run with --commit.`);
    return;
  }

  const { data: deleted, error: delErr } = await supabase
    .from("product_learnings")
    .delete()
    .eq("campaign_id", SEED_TAG)
    .select("id");
  if (delErr) {
    console.error("Delete failed:", delErr.message);
    process.exit(1);
  }
  console.log(`\nDeleted ${deleted?.length || 0} seeded learning row(s). Done.`);
}

main().catch((err) => {
  console.error("Cleanup failed:", err);
  process.exit(1);
});
