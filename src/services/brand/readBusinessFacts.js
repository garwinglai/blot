/**
 * The deep read of a business's site, run once the account exists: the pages that hold facts
 * and customer words, read into business_facts.
 *
 * ⚠️ NOT ON THE SIGNUP SCREEN. The quick read there is tuned to the second, because a stranger
 * is watching it. This one reads more pages with a stronger model, so it runs after the account
 * exists (auth callback `after()`, the brand kit import, or the brand kit asking for it) and says
 * where it is in business_profiles.facts_status, which the brand kit shows as still reading.
 */
import { scrapeMultiplePages } from "@/services/scraping/firecrawl";
import { readablePageText } from "@/lib/utils/readablePageText";
import { pickFactPages } from "@/lib/brand/pickFactPages";
import { extractBusinessFacts } from "@/lib/ai/agents/brand/extractBusinessFacts";
import { addBusinessFacts, setFactsStatus } from "./businessFacts";
import { meterForLLM } from "@/lib/billing/credits";
import { runWithUsageMeter } from "@/lib/billing/usageContext";

const PAGE_CHARS = 8000;
const TOTAL_CHARS = 40000;

/** The pages to read as text: those the signup crawl kept, plus the fact pages it skipped. */
async function factPages(scrapedPages, siteUrl) {
  const kept = (scrapedPages || []).filter((p) => p?.url && p?.markdown);
  // An account from before the signup crawl kept its pages: read the homepage first.
  if (!kept.length && siteUrl) {
    const [homePage] = await scrapeMultiplePages([siteUrl], {}).catch(() => []);
    if (homePage?.markdown) kept.push({ url: siteUrl, markdown: homePage.markdown });
  }
  const home = kept[0]?.markdown || "";
  const extra = pickFactPages(home, siteUrl, kept.map((p) => p.url));
  const fetched = extra.length
    ? await scrapeMultiplePages(extra, {}).catch(() => [])
    : [];
  const all = [...kept, ...fetched.map((p, i) => ({ url: p?.metadata?.sourceURL || extra[i], markdown: p?.markdown }))];
  let budget = TOTAL_CHARS;
  return all.flatMap((p) => {
    const text = readablePageText(p.markdown).slice(0, Math.min(PAGE_CHARS, budget));
    budget -= text.length;
    return text.length > 200 ? [{ url: p.url, text }] : [];
  });
}

/**
 * @returns {Promise<{ok: boolean, added: number}>}
 */
export async function readBusinessFacts(supabase, { userId, businessId }) {
  const { data: biz } = await supabase.from("business_profiles")
    .select("business_name, source_url, branding(scraped_pages)").eq("id", businessId).maybeSingle();
  const scraped = (Array.isArray(biz?.branding) ? biz.branding[0] : biz?.branding)?.scraped_pages;
  if (!biz?.source_url && !scraped?.length) return { ok: false, added: 0 };

  await setFactsStatus(supabase, businessId, "reading");
  try {
    // Comped like the onboarding brand import: an Opus read plus Firecrawl pages that the owner
    // never asked for. It was unmetered, so its cost reached no table at all.
    const meter = meterForLLM({ userId, supabase }, "brand", { comped: true });
    const pages = await runWithUsageMeter(meter, () => factPages(scraped, biz.source_url));
    const facts = await extractBusinessFacts({ name: biz.business_name, pages, meter });
    const added = await addBusinessFacts(supabase, { userId, businessId, facts, source: "site" });
    await setFactsStatus(supabase, businessId, "ready");
    console.log(`[readBusinessFacts] ${biz.business_name}: ${pages.length} pages, ${facts.length} facts, ${added} new`);
    return { ok: true, added };
  } catch (err) {
    console.error("[readBusinessFacts] failed:", err?.message || err);
    await setFactsStatus(supabase, businessId, "failed");
    return { ok: false, added: 0 };
  }
}

/** A read still marked reading after this long died with its function; it may be started again. */
export const STALE_READ_MS = 6 * 60 * 1000;

export const readIsLive = (profile) => profile?.facts_status === "reading"
  && Date.now() - new Date(profile.facts_read_at || 0).getTime() < STALE_READ_MS;

/** The deep read for a user's business, when there is one to read. Uses the caller's client. */
export async function readFactsForUser(supabase, userId) {
  const { data: profile } = await supabase.from("business_profiles")
    .select("id, facts_status, facts_read_at").eq("user_id", userId).maybeSingle();
  if (!profile?.id || readIsLive(profile)) return { ok: false, added: 0 };
  return readBusinessFacts(supabase, { userId, businessId: profile.id });
}
