#!/usr/bin/env node
/**
 * backfill-meta-ads.mjs — move every launched ad from the old launch photocopy
 * (generated_ads + creative_experiments) into meta_ads, once.
 *
 * Each generated_ads row with a meta_ad_id becomes one meta_ads row:
 *   - plan_id        from its experiment
 *   - ad_index       from the stamp it carried (metadata.ad_index), else the draft creative
 *                    holding the same picture (metadata.asset_id)
 *   - campaign_id    the internal campaigns row of the Meta campaign the ad is in (asked of
 *                    Meta), else the plan's own campaign link
 *   - meta_adset_id, meta_creative_id, name   asked of Meta; null when Meta no longer has the ad
 *   - strategy       the stamp fields it carried
 *   - launched_at    when the row was written, which is when the push ran
 *
 * Only the FIRST Meta ad per creative was ever recorded, so a second copy in another ad set
 * cannot be recovered from the database. Meta is asked for every ad in each recorded ad's
 * campaign, and any ad there showing the same creative image is added too.
 *
 * Dry run by default. Re-runnable: rows already in meta_ads are skipped.
 *
 * Usage:
 *   node scripts/backfill-meta-ads.mjs            # print what would be written
 *   node scripts/backfill-meta-ads.mjs --write    # write it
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
const STAMP_KEYS = ["angle_key", "angle_key_source", "angle_label", "awareness", "buyer_reason", "ad_index", "carries_offer", "offer_type", "creative_tags"];

async function graph(path, token) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${GRAPH}/${path}${sep}access_token=${encodeURIComponent(token)}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) return null;
  return body;
}

const { data: launchedRows, error } = await supabase
  .from("generated_ads")
  .select("id, user_id, meta_ad_id, metadata, experiment_id, created_at")
  .not("meta_ad_id", "is", null);
if (error) throw new Error(`generated_ads read failed: ${error.message}`);
console.log(`${launchedRows.length} launched ad(s) in the old photocopy`);

const { data: existing } = await supabase.from("meta_ads").select("meta_ad_id");
const have = new Set((existing || []).map((r) => r.meta_ad_id));

const expIds = [...new Set(launchedRows.map((r) => r.experiment_id).filter(Boolean))];
const { data: exps } = await supabase.from("creative_experiments").select("id, plan_id").in("id", expIds);
const planOfExp = Object.fromEntries((exps || []).map((e) => [e.id, e.plan_id]));
const planIds = [...new Set(Object.values(planOfExp))];
const { data: plans } = await supabase.from("campaign_plans").select("id, campaign_entity_id, campaign_entity_ids").in("id", planIds);
const planById = Object.fromEntries((plans || []).map((p) => [p.id, p]));
const { data: drafts } = await supabase.from("creative_cohort_drafts").select("plan_id, creatives").in("plan_id", planIds);
const draftsByPlan = Object.fromEntries((drafts || []).map((d) => [d.plan_id, d.creatives || []]));

const userIds = [...new Set(launchedRows.map((r) => r.user_id))];
const tokenByUser = {};
for (const userId of userIds) {
  const { data: ints } = await supabase.from("user_integrations").select("access_token").eq("user_id", userId).eq("platform", "meta").eq("is_active", true);
  tokenByUser[userId] = (ints || []).map((i) => i.access_token).filter(Boolean);
}
const { data: campaigns } = await supabase.from("campaigns").select("id, user_id, meta_campaign_id").not("meta_campaign_id", "is", null);
const campaignByMeta = Object.fromEntries((campaigns || []).map((c) => [`${c.user_id}:${c.meta_campaign_id}`, c.id]));

async function metaAd(userId, metaAdId) {
  for (const token of tokenByUser[userId] || []) {
    const ad = await graph(`${metaAdId}?fields=name,adset_id,campaign_id,creative{id,image_hash}`, token);
    if (ad) return { ad, token };
  }
  return { ad: null, token: null };
}

const rows = [];
const seen = new Set(have);
for (const r of launchedRows) {
  const m = r.metadata || {};
  const planId = planOfExp[r.experiment_id] || null;
  const plan = planById[planId] || {};
  const creatives = draftsByPlan[planId] || [];
  const adIndex = Number.isInteger(m.ad_index)
    ? m.ad_index
    : (creatives.find((c) => c?.asset_id && c.asset_id === m.asset_id)?.ad_index ?? null);
  const strategy = Object.fromEntries(STAMP_KEYS.filter((k) => k in m).map((k) => [k, m[k]]));
  const planCampaign = plan.campaign_entity_id
    || (Array.isArray(plan.campaign_entity_ids) ? (plan.campaign_entity_ids[0]?.id || plan.campaign_entity_ids[0]) : null);

  const { ad, token } = await metaAd(r.user_id, r.meta_ad_id);
  const campaignId = (ad?.campaign_id && campaignByMeta[`${r.user_id}:${ad.campaign_id}`]) || planCampaign;
  if (!campaignId) {
    console.warn(`  skip ${r.meta_ad_id}: no campaign row to link it to`);
    continue;
  }
  const base = {
    user_id: r.user_id, campaign_id: campaignId, plan_id: planId, ad_index: adIndex,
    source: "plan_launch", strategy: Object.keys(strategy).length ? { ...strategy, ad_index: adIndex } : null,
    launched_at: r.created_at,
  };
  const push = (metaAdId, info) => {
    if (seen.has(metaAdId)) return;
    seen.add(metaAdId);
    rows.push({
      ...base, meta_ad_id: metaAdId,
      meta_adset_id: info?.adset_id || null, meta_creative_id: info?.creative?.id || null, name: info?.name || null,
    });
  };
  push(String(r.meta_ad_id), ad);

  // The copies the old record dropped: other ads in the same campaign showing this picture.
  const hash = ad?.creative?.image_hash || m.meta_image_hash || null;
  if (ad?.campaign_id && token && hash) {
    const siblings = await graph(`${ad.campaign_id}/ads?fields=name,adset_id,creative{id,image_hash}&limit=200`, token);
    for (const s of siblings?.data || []) {
      if (s.id !== String(r.meta_ad_id) && s.creative?.image_hash === hash) push(String(s.id), s);
    }
  }
}

console.log(`${rows.length} row(s) to write (${have.size} already in meta_ads):`);
for (const row of rows) {
  console.log(`  ${row.meta_ad_id}  campaign ${row.campaign_id}  plan ${row.plan_id}  ad_index ${row.ad_index}  adset ${row.meta_adset_id}  "${row.name}"`);
}
if (!WRITE) {
  console.log("Dry run. Re-run with --write to save.");
  process.exit(0);
}
if (rows.length) {
  const { error: insErr } = await supabase.from("meta_ads").insert(rows);
  if (insErr) throw new Error(`meta_ads insert failed: ${insErr.message}`);
}
console.log(`Wrote ${rows.length} row(s).`);
