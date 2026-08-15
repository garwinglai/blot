#!/usr/bin/env node
/**
 * refresh-brand-pages.mjs
 *
 * Force a re-read of one account's brand pages, ignoring the TTL.
 *
 * Why a script and not the app: the automatic refresh in
 * lib/brand/refreshStalePages.js only fires from a campaign build once the
 * stored snapshot is over a week old. That is the right default and it is no
 * help when you already KNOW the copy is wrong and want the next campaign to be
 * right — which is exactly the state blot.dev's own account was in on
 * 2026-08-15: a snapshot from 08-10 saying "1,000 free credits" after the real
 * grant became 3,000, five days old, two days short of the TTL.
 *
 * It re-fetches the SAME urls already recorded on the row (a refresh, not a
 * crawl) through the real scrapeMultiplePages, so the new markdown normalization
 * applies. Only `scraped_pages` is written. Nothing else on the brand kit is
 * touched — unlike a full brand-kit re-import, which would also rewrite colours,
 * voice and value props from a fresh LLM pass.
 *
 * Usage:
 *   node scripts/refresh-brand-pages.mjs --email garwing@blot.dev --dry
 *   node scripts/refresh-brand-pages.mjs --email garwing@blot.dev
 *
 * COST: one Firecrawl page per url on the row (4 for blot.dev). --dry spends
 * nothing and only prints what WOULD change.
 */

import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { scrapeMultiplePages } from "@/services/scraping/firecrawl";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

const EMAIL = opt("email", null);
const DRY = flag("dry");
if (!EMAIL) die("Pass --email <address>");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) die("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY in .env.local");
const supabase = createClient(url, key);

/** Everything worth eyeballing before and after, so a bad write is obvious. */
const CLAIMS = [/[\d,]+\s*(free\s*)?credits/gi, /\$[\d,]{2,}/g, /00123456789/g];
function claimsIn(markdown) {
  return CLAIMS.flatMap((re) => [...String(markdown || "").matchAll(re)].map((m) => m[0]));
}

const { data: users } = await supabase.auth.admin.listUsers({ perPage: 200 });
const user = (users?.users || []).find((u) => u.email === EMAIL);
if (!user) die(`No auth user for ${EMAIL}`);

const { data: profile } = await supabase
  .from("business_profiles").select("id, business_name")
  .eq("user_id", user.id)
  .order("last_scraped_at", { ascending: false, nullsFirst: false })
  .limit(1).maybeSingle();
if (!profile?.id) die(`No business_profiles row for ${EMAIL}`);

const { data: branding } = await supabase
  .from("branding").select("id, scraped_pages").eq("business_id", profile.id).maybeSingle();
const cached = Array.isArray(branding?.scraped_pages) ? branding.scraped_pages : [];
if (!branding?.id || cached.length === 0) die("Nothing scraped yet — run a brand-kit import first");

const urls = cached.map((p) => p?.url).filter(Boolean);
if (urls.length !== cached.length) die("A recorded page has no url; refusing to scramble the set");

console.log(`\n${profile.business_name} (${EMAIL}) — ${cached.length} pages`);
console.log(`last fetched: ${cached[0]?.fetched_at || "unknown"}\n`);
console.log("── BEFORE ──");
for (const p of cached) console.log(`  ${p.url}\n    ${[...new Set(claimsIn(p.markdown))].join(" · ") || "(no figures)"}`);

if (DRY) { console.log("\n--dry: nothing fetched, nothing written."); process.exit(0); }

console.log("\nre-fetching…");
const results = await scrapeMultiplePages(urls, { includeImages: false });

const fetchedAt = new Date().toISOString();
let refreshed = 0;
const merged = cached.map((page, i) => {
  const md = typeof results?.[i]?.markdown === "string" ? results[i].markdown.trim() : "";
  if (results?.[i]?.success !== false && md) {
    refreshed += 1;
    return { ...page, markdown: results[i].markdown, fetched_at: fetchedAt };
  }
  console.warn(`  ! kept cached copy of ${page.url} (fetch returned nothing)`);
  return page;
});
if (refreshed === 0) die("Every page failed — leaving the cache alone");

console.log("\n── AFTER ──");
for (const p of merged) console.log(`  ${p.url}\n    ${[...new Set(claimsIn(p.markdown))].join(" · ") || "(no figures)"}`);

const { error } = await supabase.from("branding").update({ scraped_pages: merged }).eq("id", branding.id);
if (error) die(`Write failed: ${error.message}`);
await supabase.from("business_profiles").update({ last_scraped_at: fetchedAt }).eq("id", profile.id);

console.log(`\n✓ Refreshed ${refreshed}/${urls.length} pages at ${fetchedAt}`);
