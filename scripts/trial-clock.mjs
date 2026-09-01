#!/usr/bin/env node
/**
 * trial-clock.mjs — move one account's trial clock, for QA.
 *
 * Usage:
 *   node scripts/trial-clock.mjs status               # every account
 *   node scripts/trial-clock.mjs expire <email>       # 8 days ago -> trial is over
 *   node scripts/trial-clock.mjs reset  <email>       # back to now -> full 7 days
 *   node scripts/trial-clock.mjs day6   <email>       # 6 days ago -> "1 day left"
 *
 * ⚠️ THIS WRITES TO THE REAL DATABASE. `trial_grants` is the only table it can
 * touch and `trial_started_at` is the only column, so the blast radius is one
 * date on one row and `reset` always undoes it. It does NOT create accounts,
 * grant credits, or alter a subscription.
 *
 * ⚠️ EXPIRING A SUBSCRIBER DOES NOTHING VISIBLE, AND THAT IS NOT A BUG. The gate
 * requires never-subscribed (`plan: free`, `subscription_status: inactive`), so
 * garwing@blot.dev and team@blot.dev skip the trial system entirely however old
 * their clock reads. Test with a free account — `status` marks which are which.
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

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

const DAY = 86400000;
const OFFSETS = { expire: -8, day6: -6, reset: 0 };

/** Mirrors normalizeEmail in lib/tools/freeToolStore: case, +tag, googlemail. */
function normalize(email) {
  const t = String(email || "").trim().toLowerCase();
  const at = t.lastIndexOf("@");
  if (at <= 0) return t;
  let local = t.slice(0, at);
  let domain = t.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  return `${local}@${domain}`;
}

const [cmd, email] = process.argv.slice(2);

async function status() {
  const { data: rows } = await db
    .from("trial_grants").select("email_normalized, trial_started_at").order("email_normalized");
  const { data: auth } = await db.auth.admin.listUsers();
  const { data: credits } = await db.from("user_credits").select("user_id, plan, subscription_status");
  const planByEmail = new Map();
  for (const u of auth.users) {
    const c = credits.find((x) => x.user_id === u.id);
    planByEmail.set(normalize(u.email || ""), c || {});
  }

  console.log("email".padEnd(30), "plan".padEnd(7), "days left".padEnd(10), "gate");
  console.log("-".repeat(66));
  for (const r of rows || []) {
    const c = planByEmail.get(r.email_normalized) || {};
    const left = Math.max(0, Math.ceil((Date.parse(r.trial_started_at) + 7 * DAY - Date.now()) / DAY));
    const neverSubscribed =
      (c.plan || "free") === "free" && (c.subscription_status || "inactive") === "inactive";
    const gate = !neverSubscribed ? "n/a (subscriber)" : left > 0 ? "open" : "BLOCKED";
    console.log(r.email_normalized.padEnd(30), (c.plan || "-").padEnd(7), String(left).padEnd(10), gate);
  }
}

async function move() {
  if (!(cmd in OFFSETS)) {
    console.error("Usage: node scripts/trial-clock.mjs status|expire|day6|reset [email]");
    process.exit(1);
  }
  if (!email) {
    console.error(`Which account? e.g. node scripts/trial-clock.mjs ${cmd} someone@example.com`);
    process.exit(1);
  }
  const key = normalize(email);
  const startedAt = new Date(Date.now() + OFFSETS[cmd] * DAY).toISOString();

  const { data, error } = await db
    .from("trial_grants")
    .update({ trial_started_at: startedAt, updated_at: new Date().toISOString() })
    .eq("email_normalized", key)
    .select("email_normalized, trial_started_at");

  if (error) { console.error("Failed:", error.message); process.exit(1); }
  if (!data?.length) {
    console.error(`No trial_grants row for "${key}". Sign that account up first, or check the spelling.`);
    process.exit(1);
  }
  const left = Math.max(0, Math.ceil((Date.parse(startedAt) + 7 * DAY - Date.now()) / DAY));
  console.log(`${key} -> started ${startedAt} (${left} days left)`);
  console.log(left > 0 ? "Gate is OPEN." : "Gate is BLOCKED — spend actions should now 402 trial_over.");
}

await (cmd === "status" || !cmd ? status() : move());
