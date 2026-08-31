#!/usr/bin/env node
/**
 * reset-lead.mjs
 *
 * Wipes onboarding_leads rows so /start can be tested from a clean slate.
 *
 * ⚠️ CLEARING COOKIES AND CACHE DOES NOT DO THIS, WHICH IS THE WHOLE REASON THIS
 * SCRIPT EXISTS. Two lookups in leadStore.js are keyed by what the visitor TYPES,
 * not by anything the browser holds:
 *   - findResumableLead(email, website) — the "pick up where you left off"
 *     feature. Same email + same host on an unclaimed row and the server hands
 *     back that exact transcript, on any device, in any browser.
 *   - findReusableAnalysis(website) — 7-day same-host reuse of an unclaimed
 *     analysis, so a retest of the same site skips the read and replays the old
 *     brand and audit. It does not even look at the email.
 * Both are deliberate. Both make a fresh test impossible from the browser side.
 *
 * ⚠️ IT ONLY EVER TOUCHES onboarding_leads. A CLAIMED lead has already been
 * copied into a real account (brand kit, landing audit, survey), and deleting
 * the row does not un-claim any of that — it just destroys the record of what
 * that account was shown before it existed. --claimed is there for a test
 * account you own; do not point it at a real one.
 *
 * Usage:
 *   node scripts/reset-lead.mjs                        # dry run, ALL unclaimed
 *   node scripts/reset-lead.mjs --commit               # delete them
 *   node scripts/reset-lead.mjs --email a@b.com --commit
 *   node scripts/reset-lead.mjs --site yourstore.com --commit
 *   node scripts/reset-lead.mjs --email a@b.com --claimed --commit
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

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : null;
};
const COMMIT = argv.includes("--commit");
const INCLUDE_CLAIMED = argv.includes("--claimed");
const EMAIL = (flag("email") || "").trim().toLowerCase() || null;
const SITE = (flag("site") || "").trim() || null;

/** The same host comparison leadStore uses, so this matches what the app matches. */
function hostOf(url) {
  if (!url) return null;
  try {
    const withScheme = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    return new URL(withScheme).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

async function main() {
  let query = supabase
    .from("onboarding_leads")
    .select("id, email, website_url, stage, claimed_by, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);

  if (!INCLUDE_CLAIMED) query = query.is("claimed_by", null);
  if (EMAIL) query = query.eq("email", EMAIL);

  const { data, error } = await query;
  if (error) {
    console.error("Read failed:", error.message);
    process.exit(1);
  }

  // Host filtering in JS, not SQL: www/bare/trailing-slash are one website and
  // SQL equality is not. Same reason leadStore does it this way.
  const wantedHost = SITE ? hostOf(SITE) : null;
  const rows = (data || []).filter((r) => !wantedHost || hostOf(r.website_url) === wantedHost);

  if (!rows.length) {
    console.log("Nothing matches. Already clean.");
    return;
  }

  console.log(`${rows.length} lead row(s)${COMMIT ? " to delete" : " would be deleted"}:\n`);
  for (const r of rows) {
    const claimed = r.claimed_by ? "  CLAIMED" : "";
    console.log(`  ${r.created_at.slice(0, 16)}  ${r.email}  ${r.website_url}  [${r.stage}]${claimed}`);
  }

  if (!COMMIT) {
    console.log("\nDry run. Re-run with --commit to delete.");
    return;
  }

  const { error: delError } = await supabase
    .from("onboarding_leads")
    .delete()
    .in("id", rows.map((r) => r.id));

  if (delError) {
    console.error("\nDelete failed:", delError.message);
    process.exit(1);
  }
  console.log(`\nDeleted ${rows.length} row(s). /start is clean for those email/site pairs.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
