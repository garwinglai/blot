// One-off: copy garwing@blot.dev asset files into team@blot.dev's storage folder
// and repoint the already-copied DB rows at the new paths.
//
// Run:  node scripts/copy-assets-storage.mjs
// Needs: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

// minimal .env.local loader (no extra deps)
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = "assets";
const SRC_USER = "9f1e3e8e-807c-4bec-8678-4d1339812bd1"; // garwing@blot.dev
const DST_USER = "2296f419-14bd-4fce-86db-8660d21ffb6f"; // team@blot.dev

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// team rows that still point at garwing's folder
const { data: rows, error } = await sb
  .from("assets")
  .select("id, storage_path")
  .eq("user_id", DST_USER)
  .like("storage_path", `${SRC_USER}/%`);

if (error) throw error;
console.log(`Found ${rows.length} rows to fix`);

let ok = 0, skipped = 0, failed = 0;
for (const row of rows) {
  const oldPath = row.storage_path;
  const newPath = oldPath.replace(`${SRC_USER}/`, `${DST_USER}/`);

  // copy the object inside the bucket (service role bypasses RLS)
  const { error: copyErr } = await sb.storage.from(BUCKET).copy(oldPath, newPath);
  if (copyErr && !/exists/i.test(copyErr.message)) {
    console.error(`COPY FAIL ${oldPath}: ${copyErr.message}`);
    failed++;
    continue;
  }
  if (copyErr) skipped++; // already existed

  const { error: updErr } = await sb
    .from("assets")
    .update({ storage_path: newPath })
    .eq("id", row.id);
  if (updErr) {
    console.error(`UPDATE FAIL ${row.id}: ${updErr.message}`);
    failed++;
    continue;
  }
  ok++;
}

console.log(`Done. updated=${ok} alreadyExisted=${skipped} failed=${failed}`);
