#!/usr/bin/env node
/**
 * finish-stranded-onboarding.mjs
 *
 * One-off migration for the accounts left behind when /onboarding was retired
 * (2026-08-31). Onboarding now happens at /start, before the account exists, so
 * every new account arrives with onboarding_completed already true. These are
 * the ones created under the old flow that never finished it.
 *
 * ⚠️ WHY THE FLAG MATTERS MORE THAN THE ROUTE. onboarding_completed is not just
 * where /auth/callback used to send people. It gates credits
 * (lib/billing/creditGate.js treats onboarding-time scraping as free and the
 * same action later as metered) and it hides the Getting Started checklist. An
 * account stuck at false now sits outside both, permanently, with no flow left
 * that could ever flip it — /onboarding redirects to /home.
 *
 * ⚠️ IT FLIPS A FLAG, IT DOES NOT DELETE ANYONE. Two of the three accounts this
 * was written for are real prospects (one reached step 6 of 7). Marking them
 * complete lets them into /home with the checklist as their next step, which is
 * strictly better than a dead route, and it is reversible — deleting them is not.
 *
 * ⚠️ IT REFUSES ANY ACCOUNT WITH REAL WORK. A profile carrying campaign plans or
 * conversations is not stranded mid-onboarding, it is an account whose flag is
 * wrong for some other reason, and this script is not the place to guess why.
 *
 * Usage:
 *   node scripts/finish-stranded-onboarding.mjs           # dry run
 *   node scripts/finish-stranded-onboarding.mjs --commit  # write
 *
 * Needs SUPABASE_SECRET_KEY in .env.local.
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
const SERVICE_KEY = env.SUPABASE_SECRET_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const commit = process.argv.includes("--commit");

const { data: stranded, error } = await supabase
  .from("user_profiles")
  .select("user_id, email, onboarding_state")
  .eq("onboarding_completed", false);

if (error) {
  console.error("Lookup failed:", error.message);
  process.exit(1);
}

if (!stranded?.length) {
  console.log("Nothing stranded. Every account has finished onboarding.");
  process.exit(0);
}

console.log(`${stranded.length} account(s) with onboarding_completed = false\n`);

const eligible = [];
for (const row of stranded) {
  const [{ count: plans }, { count: chats }] = await Promise.all([
    supabase.from("campaign_plans").select("id", { count: "exact", head: true }).eq("user_id", row.user_id),
    supabase.from("conversations").select("id", { count: "exact", head: true }).eq("user_id", row.user_id),
  ]);

  const step = row.onboarding_state?.currentStep ?? "-";
  const site = row.onboarding_state?.websiteUrl ?? "no website";
  const busy = (plans || 0) > 0 || (chats || 0) > 0;

  console.log(
    `  ${busy ? "SKIP" : "FIX "}  step ${String(step).padEnd(3)} ${site.padEnd(34)} ` +
      `plans=${plans || 0} chats=${chats || 0}`,
  );
  if (busy) {
    console.log("        ^ has real work — left alone, look at this one by hand");
    continue;
  }
  eligible.push(row);
}

if (!eligible.length) {
  console.log("\nNothing to do.");
  process.exit(0);
}

if (!commit) {
  console.log(`\nDry run. Re-run with --commit to mark ${eligible.length} account(s) complete.`);
  process.exit(0);
}

const now = new Date().toISOString();
let done = 0;
for (const row of eligible) {
  const { error: upErr } = await supabase
    .from("user_profiles")
    .update({ onboarding_completed: true, onboarding_completed_at: now, updated_at: now })
    .eq("user_id", row.user_id);
  if (upErr) console.error(`  failed ${row.user_id}: ${upErr.message}`);
  else done += 1;
}

console.log(`\nMarked ${done}/${eligible.length} account(s) complete.`);
