#!/usr/bin/env node
/**
 * Test harness for Meta Ad Library API.
 *
 * Validates the API contract independently of src/services/meta/adLibrary.js,
 * so you can run this against the live API as soon as identity verification
 * clears. Once you confirm the data shape, the service in src/ is what
 * production code imports.
 *
 * Usage:
 *   node scripts/test-ad-library.mjs --term "protein powder"
 *   node scripts/test-ad-library.mjs --page 12345,67890
 *   node scripts/test-ad-library.mjs --term "meal kit" --country US,CA --limit 25
 *   node scripts/test-ad-library.mjs --term "shoes" --eu
 *
 * Requires META_APP_ID and META_APP_SECRET in .env.local.
 * Identity verification at https://www.facebook.com/ID must be approved.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

const META_API_VERSION = "v25.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;

const DEFAULT_FIELDS = [
  "id",
  "page_id",
  "page_name",
  "ad_creative_bodies",
  "ad_creative_link_titles",
  "ad_creative_link_descriptions",
  "ad_creative_link_captions",
  "ad_snapshot_url",
  "ad_delivery_start_time",
  "ad_delivery_stop_time",
  "publisher_platforms",
  "languages",
  "currency",
];

const EU_DSA_FIELDS = ["eu_total_reach", "age_country_gender_reach_breakdown"];

function loadEnvLocal() {
  try {
    const txt = readFileSync(join(process.cwd(), ".env.local"), "utf8");
    for (const line of txt.split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/i);
      if (!m) continue;
      const [, key, raw] = m;
      if (process.env[key]) continue;
      process.env[key] = raw.replace(/^["']|["']$/g, "").trim();
    }
  } catch {}
}
loadEnvLocal();

function parseArgs(argv) {
  const args = { country: ["US"], limit: 25, eu: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--term") args.term = argv[++i];
    else if (a === "--page") args.pages = argv[++i].split(",").map((s) => s.trim());
    else if (a === "--country") args.country = argv[++i].split(",").map((s) => s.trim());
    else if (a === "--limit") args.limit = Number(argv[++i]);
    else if (a === "--eu") args.eu = true;
    else if (a === "--status") args.status = argv[++i];
  }
  if (!args.term && !args.pages) args.term = "protein powder";
  return args;
}

async function callAdsArchive(params) {
  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) throw new Error("META_APP_ID and META_APP_SECRET must be set in .env.local");

  const url = new URL(`${META_API_BASE}/ads_archive`);
  url.searchParams.set("access_token", `${appId}|${appSecret}`);
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    url.searchParams.set(k, Array.isArray(v) ? JSON.stringify(v) : String(v));
  }

  const res = await fetch(url.toString());
  const data = await res.json();
  if (data.error) {
    const e = new Error(data.error.message || "Ad Library API error");
    e.metaError = data.error;
    throw e;
  }
  return data.data || [];
}

function summarizeFields(ads) {
  const total = ads.length;
  if (total === 0) return {};
  const counts = {};
  for (const ad of ads) {
    for (const key of Object.keys(ad)) {
      const v = ad[key];
      const has = Array.isArray(v) ? v.length > 0 : v != null && v !== "";
      if (has) counts[key] = (counts[key] || 0) + 1;
    }
  }
  return Object.fromEntries(
    Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => [k, `${n}/${total} (${Math.round((n / total) * 100)}%)`]),
  );
}

function topPages(ads, n = 10) {
  const m = new Map();
  for (const ad of ads) {
    const key = ad.page_name || ad.page_id;
    if (!key) continue;
    m.set(key, (m.get(key) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  console.log("\n=== Meta Ad Library Test ===");
  console.log("Args:", JSON.stringify(args, null, 2));

  const fields = args.eu ? [...DEFAULT_FIELDS, ...EU_DSA_FIELDS] : DEFAULT_FIELDS;
  const params = {
    ad_reached_countries: args.country,
    ad_active_status: args.status || "ACTIVE",
    ad_type: "ALL",
    fields: fields.join(","),
    limit: args.limit,
  };
  if (args.pages) {
    params.search_page_ids = args.pages;
    console.log(`\nFetching ads for ${args.pages.length} page(s)...`);
  } else {
    params.search_terms = args.term;
    console.log(`\nSearching ads for term: "${args.term}"...`);
  }

  let ads;
  try {
    ads = await callAdsArchive(params);
  } catch (err) {
    console.error("\n[FAIL]", err.message);
    if (err.metaError) console.error("Meta error detail:", JSON.stringify(err.metaError, null, 2));
    process.exit(1);
  }

  console.log(`\nReturned ${ads.length} ad(s).\n`);

  if (ads.length === 0) {
    console.log("No ads returned. Common causes:");
    console.log("  - Identity verification not yet approved");
    console.log("  - Term too narrow / no active ads in country");
    console.log("  - Page IDs incorrect (need numeric ID, not username)");
    return;
  }

  console.log("--- Field population across all ads ---");
  console.log(summarizeFields(ads));

  console.log("\n--- Top advertisers in result set ---");
  for (const [name, count] of topPages(ads)) console.log(`  ${count.toString().padStart(3)}  ${name}`);

  console.log("\n--- First ad (raw) ---");
  console.log(JSON.stringify(ads[0], null, 2));
}

main();
