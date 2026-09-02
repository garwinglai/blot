#!/usr/bin/env node
/**
 * backfill-competitor-research.mjs
 *
 * One-off migration for accounts that signed up BEFORE the claim learned to keep
 * their competitor research (2026-08-31).
 *
 * ⚠️ THE WORK ALREADY EXISTS AND IS ALREADY PAID FOR. Every one of these leads
 * has a full competitive set sitting in onboarding_leads.competitors — brands,
 * their ads, the computed market, Blot's read, and the winner patterns that were
 * walled behind the signup. The claim simply never copied it, so the accounts it
 * belongs to open the Research panel and see an empty state. Nothing needs
 * researching again; it needs moving.
 *
 * ⚠️ IT IMPORTS THE REAL storeResearchRun RATHER THAN REPEATING IT. A second copy
 * of the insert is how a backfilled row and a claimed row end up differing — a
 * different subject key (so they never thread together), or thumbnails that were
 * never mirrored (so the pictures die in days). Run it through vite-node so the
 * @/ aliases resolve:
 *
 *   npx vite-node --config vitest.config.js scripts/backfill-competitor-research.mjs
 *   npx vite-node --config vitest.config.js scripts/backfill-competitor-research.mjs --commit
 *
 * ⚠️ IT ADDS, IT NEVER DELETES OR OVERWRITES. An account that already has an
 * onboarding-sourced run is skipped, so running it twice cannot produce two
 * copies of the same research.
 *
 * Needs SUPABASE_SECRET_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { storeResearchRun } from "@/services/research/researchRunStore";
import { deriveSubject } from "@/lib/ads/research/researchSubject";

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

const { data: leads, error } = await supabase
  .from("onboarding_leads")
  .select("id, claimed_by, competitors, brand, created_at")
  .not("claimed_by", "is", null)
  .not("competitors", "is", null)
  .order("created_at", { ascending: true });

if (error) {
  console.error("Lookup failed:", error.message);
  process.exit(1);
}

// Who already has one, so a second run cannot duplicate anybody.
const { data: existing } = await supabase
  .from("competitor_research_runs")
  .select("user_id")
  .eq("source", "onboarding");
const alreadyDone = new Set((existing || []).map((r) => r.user_id));

/**
 * ⚠️ A CLAIMED LEAD DOES NOT PROVE THE ACCOUNT STILL EXISTS, and on the first
 * real run every single candidate was an orphan: six leads from deleted test
 * signups, whose claimed_by still pointed at auth.users rows that had been
 * removed. The insert's foreign key caught all six, correctly — but as six
 * identical stack traces that read like a broken migration rather than like
 * "there is nothing here to move". Checking first is the difference between a
 * script that reports and a script that alarms.
 */
const claimedIds = [...new Set((leads || []).map((l) => l.claimed_by))];
const live = new Set();
for (let i = 0; i < claimedIds.length; i += 100) {
  const { data: profiles } = await supabase
    .from("user_profiles")
    .select("user_id")
    .in("user_id", claimedIds.slice(i, i + 100));
  for (const p of profiles || []) live.add(p.user_id);
}

const withResearch = (leads || []).filter((l) => (l.competitors?.brands?.length || 0) > 0);
const orphaned = withResearch.filter((l) => !live.has(l.claimed_by));
const todo = withResearch.filter((l) => live.has(l.claimed_by) && !alreadyDone.has(l.claimed_by));

console.log(`${withResearch.length} claimed leads with research, ${alreadyDone.size} already moved.`);
if (orphaned.length) {
  console.log(`${orphaned.length} skipped: the account that claimed them no longer exists.`);
}
console.log(`${todo.length} to backfill.\n`);

for (const lead of todo) {
  const businessName = lead.brand?.analysis?.business_name || null;
  const subject = deriveSubject({ businessName });
  const brands = lead.competitors.brands.length;
  const winners = lead.competitors.winners?.length || 0;

  if (!commit) {
    console.log(`[dry] ${lead.claimed_by}  "${subject}"  ${brands} rivals, ${winners} patterns`);
    continue;
  }

  const run = await storeResearchRun({
    supabase,
    userId: lead.claimed_by,
    research: lead.competitors,
    subject,
    productId: null,
    country: "US",
    source: "onboarding",
  });

  console.log(
    run
      ? `[ok]  ${lead.claimed_by}  "${subject}"  ${brands} rivals, ${winners} patterns → ${run.id}`
      : `[FAIL] ${lead.claimed_by}  "${subject}" — see the error above`,
  );
}

if (!commit && todo.length) {
  console.log("\nDry run. Re-run with --commit to write.");
}
