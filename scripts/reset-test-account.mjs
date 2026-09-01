#!/usr/bin/env node
/**
 * reset-test-account.mjs — delete a test account so the signup flow can be run
 * again from scratch.
 *
 * Usage:
 *   node scripts/reset-test-account.mjs <email>            # keeps the trial record
 *   node scripts/reset-test-account.mjs <email> --full     # also clears the trial record
 *   node scripts/reset-test-account.mjs <email> --dry-run  # show what would go
 *
 * ⚠️ THE DEFAULT KEEPS trial_grants, AND THAT IS THE INTERESTING CASE.
 * That row is deliberately not linked to auth.users, so deleting the account
 * leaves it standing — which is the whole anti-re-trial mechanism. Re-signing up
 * after a default reset should hand you the REMAINDER of the original 7 days, not
 * a fresh week. If it gives you 7 again, the protection is broken.
 *
 * `--full` removes that row too, for when you want a genuinely clean first-run:
 * new account, new clock, full 7 days. Use it to test the happy path, and the
 * default to test the loophole.
 *
 * ⚠️ IT REFUSES AN ACCOUNT WITH A STRIPE SUBSCRIPTION. garwing@blot.dev and
 * team@blot.dev both carry one, and both are one typo away from the test account
 * on this machine. Deleting a subscribed account would orphan a live subscription
 * that keeps billing with nothing in the database pointing at it.
 *
 * Needs SUPABASE_SECRET_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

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

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith("--"));
const full = args.includes("--full");
const dryRun = args.includes("--dry-run");

if (!email) {
  console.error("Usage: node scripts/reset-test-account.mjs <email> [--full] [--dry-run]");
  process.exit(1);
}

/** Mirrors normalizeEmail in lib/tools/freeToolStore. */
function normalize(e) {
  const t = String(e || "").trim().toLowerCase();
  const at = t.lastIndexOf("@");
  if (at <= 0) return t;
  let local = t.slice(0, at);
  let domain = t.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  return `${local}@${domain}`;
}

const { data: list, error: listErr } = await db.auth.admin.listUsers();
if (listErr) { console.error("Could not list users:", listErr.message); process.exit(1); }

const user = list.users.find((u) => (u.email || "").toLowerCase() === email.toLowerCase());
if (!user) {
  console.log(`No account for ${email}. Nothing to delete.`);
} else {
  const { data: credits } = await db
    .from("user_credits")
    .select("plan, balance, stripe_subscription_id, subscription_status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (credits?.stripe_subscription_id) {
    console.error(
      `REFUSING: ${email} has a Stripe subscription (${credits.subscription_status}).\n` +
      "Deleting it would orphan a live subscription that keeps billing. Cancel it in\n" +
      "Stripe first, or pick a different account.",
    );
    process.exit(1);
  }

  // Counted before the delete so the summary reflects what actually went.
  const counts = {};
  for (const table of ["conversations", "credit_ledger", "campaign_plans", "campaigns", "assets"]) {
    const { count } = await db.from(table).select("id", { count: "exact", head: true }).eq("user_id", user.id);
    counts[table] = count ?? 0;
  }

  console.log(`account   ${email} (${user.id})`);
  console.log(`plan      ${credits?.plan || "-"}, ${credits?.balance ?? 0} credits`);
  console.log(`cascades  ${Object.entries(counts).map(([t, c]) => `${t}:${c}`).join("  ")}`);

  if (dryRun) {
    console.log("\n--dry-run: nothing deleted.");
  } else {
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) { console.error("Delete failed:", error.message); process.exit(1); }
    console.log("\ndeleted the auth user; owned rows cascade with it.");
  }
}

// ── The trial record, which is the point of the flag ────────────────────────
const key = normalize(email);
const { data: grant } = await db
  .from("trial_grants").select("trial_started_at").eq("email_normalized", key).maybeSingle();

if (!grant) {
  console.log(`\ntrial_grants: no row for ${key}. Next signup starts a fresh 7 days.`);
} else if (full) {
  if (dryRun) {
    console.log(`\n--dry-run: would DELETE trial_grants row for ${key}.`);
  } else {
    await db.from("trial_grants").delete().eq("email_normalized", key);
    console.log(`\ntrial_grants: row for ${key} DELETED. Next signup gets a full 7 days.`);
  }
} else {
  const left = Math.max(
    0,
    Math.ceil((Date.parse(grant.trial_started_at) + 7 * 86400000 - Date.now()) / 86400000),
  );
  console.log(`\ntrial_grants: row KEPT (started ${grant.trial_started_at}).`);
  console.log(`  Next signup with this email resumes the remainder: ${left} day(s) left.`);
  console.log("  That is the anti-re-trial protection working. Pass --full to wipe it.");
}
