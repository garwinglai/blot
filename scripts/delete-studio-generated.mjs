#!/usr/bin/env node
/**
 * delete-studio-generated.mjs
 *
 * One-off cleanup after the Creative Studio was removed. The studio wrote every
 * render to `assets/{userId}/studio-generated/` and swept anything older than 7
 * days on account access; that sweep lived in the deleted service, so what is left
 * would sit in the bucket forever with no code that knows it exists.
 *
 * ⚠️ IT DELETES THROUGH THE STORAGE API, NOT WITH SQL. Removing the `storage.objects`
 * row leaves the actual bytes behind in the backend — the row is the index, not the
 * file. `storage.remove()` is the only call that takes both.
 *
 * ⚠️ IT REFUSES ANYTHING AN `assets` ROW POINTS AT. Promoting a studio ad to My
 * Creatives COPIED it under a different prefix, so a referenced object here would
 * mean that assumption is wrong somewhere — and the right response to that is to
 * stop, not to delete a picture somebody kept.
 *
 * ⚠️ AND ANYTHING OUTSIDE THE PREFIX. Every path is re-checked against
 * `/studio-generated/` immediately before the call, so a listing bug cannot widen
 * the blast radius into the rest of a user's bucket.
 *
 * Usage:
 *   npx vite-node --config vitest.config.js scripts/delete-studio-generated.mjs
 *   npx vite-node --config vitest.config.js scripts/delete-studio-generated.mjs --commit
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

const BUCKET = "assets";
const MARKER = "/studio-generated/";
const commit = process.argv.includes("--commit");

/**
 * ⚠️ LISTED THROUGH THE STORAGE API, NOT BY QUERYING storage.objects. That table is
 * readable from the SQL console but PostgREST does not expose the `storage` schema,
 * so a client query dies with "Invalid schema: storage". Walking the folders costs
 * one request per user and works with the key we already have.
 */
async function listStudioObjects() {
  const { data: folders, error } = await supabase.storage.from(BUCKET).list("", { limit: 1000 });
  if (error) throw new Error(`Could not list the bucket: ${error.message}`);

  const out = [];
  // A storage "folder" is a synthetic row with no id; real files carry one.
  for (const folder of (folders || []).filter((f) => !f.id)) {
    const prefix = `${folder.name}/studio-generated`;
    const { data: files, error: e } = await supabase.storage
      .from(BUCKET)
      .list(prefix, { limit: 1000 });
    // A user who never opened the studio has no such folder, which is not an error.
    if (e || !files?.length) continue;
    for (const f of files.filter((x) => x.id)) {
      out.push({ name: `${prefix}/${f.name}`, size: Number(f.metadata?.size || 0) });
    }
  }
  return out;
}

async function main() {
  const rows = await listStudioObjects();
  const paths = rows.map((r) => r.name).filter((n) => n.includes(MARKER));
  if (!paths.length) {
    console.log("Nothing to delete — no objects under", MARKER);
    return;
  }

  // The safety check that actually matters: a kept creative is a copy under a
  // different prefix, so nothing here should be referenced.
  const { data: referenced, error: refErr } = await supabase
    .from("assets")
    .select("id, storage_path")
    .in("storage_path", paths);

  if (refErr) {
    console.error("Could not check asset references:", refErr.message);
    process.exit(1);
  }
  if (referenced?.length) {
    console.error(
      `REFUSING: ${referenced.length} of these are referenced by an assets row, which `
      + "means they were kept. Investigate before deleting:",
    );
    for (const r of referenced) console.error("  ", r.storage_path);
    process.exit(1);
  }

  const bytes = rows.reduce((n, r) => n + r.size, 0);
  console.log(`${paths.length} objects, ${(bytes / 1024 / 1024).toFixed(1)} MB`);
  for (const p of paths) console.log("  ", p);

  if (!commit) {
    console.log("\nDry run. Re-run with --commit to delete.");
    return;
  }

  // Belt and braces: never hand remove() a path that is not in the prefix.
  const safe = paths.filter((p) => p.includes(MARKER));
  if (safe.length !== paths.length) {
    console.error("REFUSING: a path outside the prefix reached the delete list.");
    process.exit(1);
  }

  const { error: delErr } = await supabase.storage.from(BUCKET).remove(safe);
  if (delErr) {
    console.error("Delete failed:", delErr.message);
    process.exit(1);
  }
  console.log(`\nDeleted ${safe.length} objects.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
