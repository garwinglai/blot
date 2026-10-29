#!/usr/bin/env node
/**
 * backfill-ad-creatives.mjs — move every plan's ads out of the creative_cohort_drafts
 * `creatives` array into ad_creatives (one row per ad), and give every launched ad in
 * meta_ads its first meta_ad_versions row.
 *
 * Re-runnable, and meant to be re-run right after deploy: until the new code is live, the
 * old code still writes the array, so a second pass picks up anything changed in between.
 *   - An ad with no current row is inserted.
 *   - An ad whose array copy is NEWER than its row (draft.updated_at > row.updated_at),
 *     DIFFERS from it, and never ran is updated from the array. A row that ran is never
 *     touched. ⚠️ Content, not just the clock: the new code stamps the draft row after every
 *     ad save, so a newer stamp alone flags ads whose copy is identical to their row.
 *   - A launched ad with no version gets one: the current row for its plan + ad number, the
 *     Meta creative it showed, and the picture Meta holds (asked of Meta, so a later swap in
 *     Ads Manager can be told apart from a words-only change).
 *
 * Dry run by default.
 *   node scripts/backfill-ad-creatives.mjs          # print what would change
 *   node scripts/backfill-ad-creatives.mjs --write  # write it
 * Needs SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.local.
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
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY);
const WRITE = process.argv.includes("--write");
const GRAPH = "https://graph.facebook.com/v25.0";

async function all(table, columns, apply = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await apply(supabase.from(table).select(columns)).range(from, from + 999);
    if (error) throw new Error(`${table} read failed: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/** Same ad whatever order its keys came back in (draftSave.sameCreative, inlined: plain node). */
function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

// ── 1. Draft arrays → rows ──
const drafts = await all("creative_cohort_drafts", "plan_id, user_id, creatives, created_at, updated_at");
const rows = await all("ad_creatives", "id, plan_id, ad_index, body, updated_at", (q) => q.is("superseded_at", null).not("plan_id", "is", null));
const rowAt = new Map(rows.map((r) => [`${r.plan_id}:${r.ad_index}`, r]));
const versions = await all("meta_ad_versions", "meta_ad_id, creative_id");
const ran = new Set(versions.map((v) => v.creative_id).filter(Boolean));

const inserts = [];
const updates = [];
for (const d of drafts) {
  for (const c of Array.isArray(d.creatives) ? d.creatives : []) {
    if (!Number.isInteger(c?.ad_index)) continue;
    const row = rowAt.get(`${d.plan_id}:${c.ad_index}`);
    if (!row) {
      inserts.push({ user_id: d.user_id, plan_id: d.plan_id, ad_index: c.ad_index, body: c, created_at: d.created_at, updated_at: d.updated_at });
    } else if (!ran.has(row.id) && d.updated_at > row.updated_at && stable(row.body) !== stable(c)) {
      updates.push({ id: row.id, body: c });
    }
  }
}
console.log(`${drafts.length} drafts: ${inserts.length} ad(s) to insert, ${updates.length} to refresh from a newer array copy`);

if (WRITE) {
  for (let i = 0; i < inserts.length; i += 200) {
    const { error } = await supabase.from("ad_creatives").insert(inserts.slice(i, i + 200));
    if (error) throw new Error(`ad_creatives insert failed: ${error.message}`);
  }
  for (const u of updates) {
    const { error } = await supabase.from("ad_creatives").update({ body: u.body }).eq("id", u.id);
    if (error) throw new Error(`ad_creatives update failed: ${error.message}`);
  }
}

// ── 2. Launched ads → first version ──
const launched = await all("meta_ads", "user_id, meta_ad_id, plan_id, ad_index, meta_creative_id, launched_at");
const hasVersion = new Set(versions.map((v) => v.meta_ad_id));
const current = WRITE
  ? new Map((await all("ad_creatives", "id, plan_id, ad_index", (q) => q.is("superseded_at", null).not("plan_id", "is", null))).map((r) => [`${r.plan_id}:${r.ad_index}`, r.id]))
  : new Map([...rowAt].map(([k, r]) => [k, r.id]));
const tokens = {};
for (const userId of new Set(launched.map((a) => a.user_id))) {
  const { data } = await supabase.from("user_integrations").select("access_token")
    .eq("user_id", userId).eq("platform", "meta").eq("is_active", true);
  tokens[userId] = (data || []).map((r) => r.access_token).filter(Boolean);
}
async function mediaKey(userId, metaAdId) {
  for (const token of tokens[userId] || []) {
    const res = await fetch(`${GRAPH}/${metaAdId}?fields=creative{image_hash,video_id,asset_feed_spec}&access_token=${encodeURIComponent(token)}`);
    const body = await res.json().catch(() => ({}));
    if (res.ok && !body.error) {
      const c = body.creative || {};
      return c.image_hash || c.asset_feed_spec?.images?.[0]?.hash || c.video_id || null;
    }
  }
  return null;
}

const firstVersions = [];
for (const a of launched) {
  if (hasVersion.has(a.meta_ad_id)) continue;
  const creativeId = a.plan_id != null && a.ad_index != null ? current.get(`${a.plan_id}:${a.ad_index}`) || null : null;
  firstVersions.push({
    user_id: a.user_id,
    meta_ad_id: a.meta_ad_id,
    creative_id: creativeId,
    meta_creative_id: a.meta_creative_id,
    meta_media_key: await mediaKey(a.user_id, a.meta_ad_id),
    shown_from: a.launched_at,
    changed_by: "blot",
  });
}
console.log(`${launched.length} launched ad(s): ${firstVersions.length} need a first version`);
for (const v of firstVersions) {
  console.log(`  ${v.meta_ad_id}  creative ${v.creative_id || "(not in a draft yet: run --write first)"}  picture ${v.meta_media_key || "unknown"}`);
}
if (!WRITE) {
  console.log("Dry run. Re-run with --write to save.");
  process.exit(0);
}
if (firstVersions.length) {
  const { error } = await supabase.from("meta_ad_versions").insert(firstVersions);
  if (error) throw new Error(`meta_ad_versions insert failed: ${error.message}`);
}
console.log("Done.");
