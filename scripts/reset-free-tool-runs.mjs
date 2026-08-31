#!/usr/bin/env node
/**
 * reset-free-tool-runs.mjs — give one email address its three free runs back.
 *
 * Usage: node scripts/reset-free-tool-runs.mjs someone@example.com
 *
 * ⚠️ THIS EXISTS BECAUSE THE SQL VERSION CANNOT WORK. Supabase guards
 * `storage.objects` with a trigger — `storage.protect_delete()` — that refuses
 * direct DELETEs and tells you to use the Storage API, precisely so a SQL cleanup
 * cannot leave real files behind with no row pointing at them. So the blobs have
 * to go through the client, which means a script rather than a paste.
 *
 * ⚠️ IT USES SUPABASE_SECRET_KEY, NOT SUPABASE_ACCESS_TOKEN. The Management API
 * token (the one scripts/apply-sql.mjs needs, and the one that is currently
 * expired) is for DDL. This is ordinary data access with the same key the app's
 * own admin client uses, so it keeps working when that token does not.
 *
 * ⚠️ ORDER IS BLOBS, THEN ROWS. free_tool_runs is the only thing that knows which
 * storage objects belong to a run: `upload_path` names the ad creative or CSV,
 * and `result.shot_paths` names the page screenshots. Delete the rows first and
 * those files are unreachable forever with nothing left to find them by. Same
 * ordering, for the same reason, as the 30-day prune in lib/tools/freeToolStore.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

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

const email = (process.argv[2] || "").trim().toLowerCase();
if (!email) {
  console.error("Usage: node scripts/reset-free-tool-runs.mjs someone@example.com");
  process.exit(1);
}
// ⚠️ A GUARD, NOT VALIDATION. Everything here is scoped by an exact match on this
// string, so an empty or wildcard-looking argument would be the one mistake that
// hands every visitor another free run.
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(`"${email}" is not an email address. Refusing to run.`);
  process.exit(1);
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.");
  process.exit(1);
}

const db = createClient(url, key);

// ── What is there. `email_normalized`, not `email`: that is the column the cap
//    is checked against and the only one guaranteed lowercase. ──
const { data: runs, error: readError } = await db
  .from("free_tool_runs")
  .select("id, tool, status, upload_path, result, created_at")
  .eq("email_normalized", email);

if (readError) {
  console.error("Could not read runs:", readError.message);
  process.exit(1);
}
if (!runs.length) {
  console.log(`Nothing to clear for ${email}.`);
  process.exit(0);
}

console.log(`Found ${runs.length} run(s) for ${email}:`);
for (const run of runs) {
  console.log(`  ${run.tool.padEnd(13)} ${run.status.padEnd(9)} ${run.created_at.slice(0, 16)}`);
}

// ── 1. Uploaded ad creatives and CSVs. ──
const uploads = runs.map((r) => r.upload_path).filter(Boolean);
if (uploads.length) {
  const { error } = await db.storage.from("free-tool-uploads").remove(uploads);
  if (error) console.warn("  upload cleanup failed:", error.message);
  else console.log(`  removed ${uploads.length} upload(s)`);
}

// ── 2. Landing-page screenshots. shot_paths is { mobile: {path}, desktop: {path} },
//       so one run contributes up to two objects. ──
const shots = runs.flatMap((r) => Object.values(r.result?.shot_paths || {}).map((s) => s?.path).filter(Boolean));
if (shots.length) {
  const { error } = await db.storage.from("free-tool-shots").remove(shots);
  if (error) console.warn("  screenshot cleanup failed:", error.message);
  else console.log(`  removed ${shots.length} screenshot(s)`);
}

// ── 3. The rows, which is what actually releases the cap. ──
const { error: deleteError } = await db.from("free_tool_runs").delete().eq("email_normalized", email);
if (deleteError) {
  console.error("Row delete failed:", deleteError.message);
  process.exit(1);
}

const { count } = await db
  .from("free_tool_runs")
  .select("id", { count: "exact", head: true })
  .eq("email_normalized", email);

console.log(`Cleared. ${count || 0} run(s) remaining for ${email}.`);
