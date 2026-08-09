#!/usr/bin/env node
/**
 * seed-landing-page-check.mjs — dev helper for testing the recommendation → chat → page-read path.
 *
 * The analyzer only raises a landing-page item when it measures a leak at a landing-or-deeper
 * funnel stage, which needs a campaign that has spent money and is bleeding at the page. That's
 * not something you can arrange on demand, so this drops an OPEN ledger item on the dogfood
 * campaign that reads like one the analyzer wrote.
 *
 * Clicking "Ask Blot" on it hands the item into chat as a FOCUSED CHECK, with the campaign pinned
 * — which is the surface under test: Blot should open the Ellie Pad page itself (no URL from you)
 * and come back with a read, using the product URL now carried in the campaign context.
 *
 * It pins itself to the analysis run already on screen (ANALYSIS_AT) so it renders alongside the
 * existing item instead of forming an orphan group.
 *
 * Usage:
 *   node scripts/seed-landing-page-check.mjs            # insert (removes a previous seed first)
 *   node scripts/seed-landing-page-check.mjs --remove   # take it back out
 *
 * Needs SUPABASE_SECRET_KEY in .env.local. Only ever touches rows it seeded (marked in
 * signal_data.seeded_by), so it cannot disturb anything the analyzer produced.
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

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY);

const USER_ID = "9f1e3e8e-807c-4bec-8678-4d1339812bd1";
// analysis_ledger.campaign_id is the META id (text), not the campaigns-table UUID.
const CAMPAIGN_ID = "120232836534350214"; // TOF - Automation Creative Winner
// The run already rendering in the panel. Sharing it puts this item in that group.
const ANALYSIS_AT = "2026-07-11T02:01:29.097Z";
const MARKER = "seed-landing-page-check";

const remove = process.argv.includes("--remove");

const { data: existing } = await supabase
  .from("analysis_ledger")
  .select("id, title")
  .eq("user_id", USER_ID)
  .eq("campaign_id", CAMPAIGN_ID)
  .contains("signal_data", { seeded_by: MARKER });

for (const row of existing || []) {
  await supabase.from("analysis_ledger").delete().eq("id", row.id);
  console.log(`removed  ${row.id}  ${row.title}`);
}
if (remove) {
  console.log(existing?.length ? "\nSeed removed." : "\nNothing seeded to remove.");
  process.exit(0);
}

// Deliberately does NOT contain the URL. The whole point of the test is whether Blot resolves the
// destination itself from the linked product, the way it now can.
const { data, error } = await supabase
  .from("analysis_ledger")
  .insert({
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    kind: "manual_task",
    status: "open",
    title: "Check the Ellie Pad page before you relaunch",
    detail:
      "This campaign paid $73 per thousand impressions, several times the normal range, so a relaunch"
      + " has to convert harder to make the same money back. The page is where that happens. Have Blot"
      + " read it and say what to change first.",
    priority_rank: 1,
    signal_data: {
      source: "on_demand_report",
      analysis_at: ANALYSIS_AT,
      monitor: "lead rate on the relaunch versus the 20.4% this campaign ran",
      seeded_by: MARKER,
    },
  })
  .select("id, title, status")
  .single();

if (error) {
  console.error("insert failed:", error.message);
  process.exit(1);
}

console.log(`\nSeeded ledger item ${data.id}`);
console.log(`  "${data.title}" (${data.status})`);
console.log("\nOpen the campaign → Blot's Analysis → it appears under RECOMMENDED.");
console.log("Click \"Ask Blot\". It should open the page WITHOUT asking you for a URL.");
console.log("\nRemove it with: node scripts/seed-landing-page-check.mjs --remove");
