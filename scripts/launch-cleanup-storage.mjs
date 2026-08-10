#!/usr/bin/env node
/**
 * launch-cleanup-storage.mjs — purge storage objects that do NOT belong to
 * team@blot.dev. These are leftovers from test accounts that were deleted long
 * ago: their auth.users rows are gone, so nothing in the app can reach them.
 *
 * The landing page serves its images from public/logo/*.png, not from Storage,
 * so no bucket object is load-bearing for the marketing site.
 *
 * Usage:
 *   node scripts/launch-cleanup-storage.mjs            # dry run, prints plan
 *   node scripts/launch-cleanup-storage.mjs --execute  # actually deletes
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const KEEP_PREFIX = "9f1e3e8e-807c-4bec-8678-4d1339812bd1"; // team@blot.dev
const BUCKETS = ["assets", "ads", "creatives", "videos"];
const EXECUTE = process.argv.includes("--execute");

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
if (!url || !key) { console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY"); process.exit(1); }

const db = createClient(url, key, { auth: { persistSession: false } });

const listAll = async (bucket, prefix = "") => {
  const out = [];
  for (let off = 0; ; off += 100) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 100, offset: off });
    if (error) { console.error(`  ! list ${bucket}/${prefix}: ${error.message}`); return out; }
    if (!data?.length) return out;
    for (const item of data) {
      const p = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) out.push(...(await listAll(bucket, p)));
      else out.push(p);
    }
    if (data.length < 100) return out;
  }
};

let totalDoomed = 0, totalKept = 0, totalRemoved = 0;

for (const bucket of BUCKETS) {
  const all = await listAll(bucket);
  const doomed = all.filter((p) => p.split("/")[0] !== KEEP_PREFIX);
  const kept = all.length - doomed.length;
  totalDoomed += doomed.length;
  totalKept += kept;

  const owners = new Set(doomed.map((p) => p.split("/")[0]));
  console.log(`${bucket}: ${all.length} objects -> delete ${doomed.length} (${owners.size} orphan owners), keep ${kept}`);

  if (!EXECUTE || !doomed.length) continue;

  for (let i = 0; i < doomed.length; i += 100) {
    const batch = doomed.slice(i, i + 100);
    const { data, error } = await db.storage.from(bucket).remove(batch);
    if (error) { console.error(`  ! remove batch @${i}: ${error.message}`); continue; }
    totalRemoved += data?.length ?? 0;
    process.stdout.write(`  removed ${Math.min(i + 100, doomed.length)}/${doomed.length}\r`);
  }
  console.log(`  done: ${bucket}`.padEnd(40));
}

console.log(
  EXECUTE
    ? `\nRemoved ${totalRemoved} objects. Kept ${totalKept} belonging to team@blot.dev.`
    : `\nDRY RUN. Would delete ${totalDoomed}, keep ${totalKept}. Re-run with --execute.`,
);
