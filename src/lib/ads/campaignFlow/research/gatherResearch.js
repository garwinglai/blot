/**
 * Run every campaign read at once and turn the results into sections, gaps and blind
 * spots. Orchestration only: readers do the I/O, section builders shape the facts.
 *
 * Two stages. The product (its URL decides which page is read), the ad account (the
 * pixel and history are read from it) and the market settings are fast and everything
 * depends on them, so they go first. The rest runs concurrently, so wall time is the
 * slowest reader, usually a cold page read. Every reader keeps its own catch: one miss
 * costs its section, never the research.
 */
import { normalizeWebUrl, isWebUrl } from "@/lib/utils/webUrl";
import { priceCampaign } from "@/lib/ads/business/priceCampaign";
import { pixelMappingGate } from "@/lib/ads/pixel/pixelEventMap";
import { formatMoney } from "@/lib/utils/money";
import { defaultReaders } from "./researchReaders";
import { readPastCampaigns } from "./readPastCampaigns";
import { createResearchProgress, tracked } from "./researchProgress";
import { researchLabels as L } from "./researchLabels";
import { buildProductSection } from "./productSection";
import { buildBrandSection } from "./brandSection";
import { buildFactsSection } from "./factsSection";
import { buildPageSection } from "./pageSection";
import { buildAccountSection } from "./accountSection";
import { buildCreativesSection } from "./creativesSection";
import { buildEconomicsSection, buildEconomicsOption, candidateObjectives, resultNoun } from "./economicsSection";
import { deriveGaps, PRODUCT_GAP_IDS } from "./gaps";

export async function gatherResearch({
  supabase, userId, conversation, productId, productTitle = null, intake,
  brandKit = null, sharedImages = [], referenceUrls = [],
  selectedAdAccountId = null, pinnedCampaignId = null, emitSSE = null, readers = defaultReaders,
}) {
  const progress = createResearchProgress(emitSSE);
  const meta = conversation?.metadata || {};
  const cacheIo = { cache: meta.strategist_cache || {}, cacheUpdates: {} };
  const { currency, objective, daily_budget_cents: dailyBudgetCents } = intake;
  const io = { supabase, userId };
  const industry = brandKit?.industry || null;

  const [productRow, account, market] = await Promise.all([
    tracked(progress, { key: "product", label: L.product.start(productTitle), found: L.product.found, group: "setup" }, () => readers.loadProduct({ ...io, productId })),
    tracked(progress, { key: "account", label: L.account.start(), found: L.account.found, group: "setup" }, () => readers.resolveAccount({ ...io, preferredAdAccountId: selectedAdAccountId || meta.selected_ad_account_id || null })),
    readers.loadMarket(io).catch(() => null),
  ]);
  const integration = account?.integration || null;
  // The landing page is the product's own page. Without one nothing is read and the owner is asked for it:
  // their homepage is a different page, and findings from it would be argued as if the ads land there.
  const rawUrl = productRow?.product_url || null;
  const url = rawUrl && isWebUrl(normalizeWebUrl(rawUrl)) ? normalizeWebUrl(rawUrl) : null;

  progress.start("brand", L.brand.start());
  const brand = buildBrandSection(brandKit);
  progress.done("brand", L.brand.found(brand));
  const creatives = buildCreativesSection({ sharedImages, referenceUrls });
  if (creatives.shared.length) { progress.start("creatives", L.creatives.start()); progress.done("creatives", L.creatives.found(creatives.shared.length)); }

  const objectives = productRow ? candidateObjectives(objective, productRow.product_type) : [];
  const pin = meta.economics_pin?.product_id === productId ? meta.economics_pin : null;
  // The benchmark lookup is the slowest read, so it gets its own row, keyed per result type.
  const benchmarkProgress = (candidate) => ({
    start: () => progress.start(`benchmarks:${candidate}`, L.benchmarks.start(resultNoun(candidate)), { group: "benchmarks" }),
    done: (found) => progress.done(`benchmarks:${candidate}`, L.benchmarks.found({ noun: resultNoun(candidate), ...found })),
  });
  const priceOne = async (candidate, priorKnowledge) => buildEconomicsOption(await priceCampaign({
    benchmarkProgress: benchmarkProgress(candidate),
    objective: candidate, product: productRow, dailyBudgetCents, industry,
    brandRecognition: market?.brandRecognition, tax: market?.tax, statedLtvCents: market?.statedLtvCents, pin, priorKnowledge,
    closeRatePct: intake.close_rate_pct, leadValueCents: intake.lead_value_cents,
    // A real cost belongs to one kind of result, so it can't price a sale and a lead at once.
    statedCpaCents: objectives.length === 1 ? intake.stated_cost_per_result_cents : null,
  }), { currency });
  const priceAll = (priorKnowledge) => Promise.all(objectives.map((c) => priceOne(c, priorKnowledge))).then((options) => ({ options }), (err) => ({ err }));

  /**
   * ⚠️ PRICING STARTS BESIDE THE READS, NOT AFTER THEM. It needs the product, the market and this
   * product's own history, never the page, the pixel or past ad sets, but it used to wait for all
   * of them: a cold page read (scrape + audit, 20-60s) and a cold benchmark lookup (web search,
   * 20-30s) ran one after the other on the turn the owner first waits on. Same inputs, same
   * result, now side by side.
   */
  const priorKnowledgeRead = readers.loadPriorKnowledge({ ...io, productId, objective }).catch(() => null);
  const pricing = productRow ? priorKnowledgeRead.then((known) => priceAll(known)) : null;

  const [pageRes, pixel, past, priorKnowledge, customerLists, pastCampaigns, factRows] = await Promise.all([
    url ? tracked(progress, { key: "page", label: L.page.start(url), found: (r) => L.page.found(url, r), missed: L.page.missed(url), group: "reads" }, () => readers.readPage({ ...io, url, productId, objective })) : null,
    integration ? tracked(progress, { key: "pixel", label: L.pixel.start(), found: L.pixel.found, group: "reads" }, () => readers.readPixel({ ...io, integration })) : null,
    integration ? tracked(progress, { key: "past", label: L.past.start(integration.metadata?.ad_account_name), group: "reads" }, () => readPastCampaigns({ readers, ...io, ...cacheIo, integration, product: productRow, productId, objective, industry })) : null,
    priorKnowledgeRead,
    integration && readers.loadCustomerLists ? readers.loadCustomerLists(io).catch(() => null) : null,
    readers.loadPastCampaignAngles ? readers.loadPastCampaignAngles({ ...io, productId }).catch(() => null) : null,
    readers.loadFacts && brandKit?.business_id ? readers.loadFacts({ ...io, businessId: brandKit.business_id, productId }).catch(() => []) : [],
  ]);

  // A Sales or Leads build refuses while the pixel's events are unnamed, so it is a gap now rather than a refusal at build.
  const pixelUnmapped = Boolean(integration) && objectives.some((o) => pixelMappingGate({ objective: o, metadata: integration.metadata }));
  const accountSection = buildAccountSection({
    account, pixelChoice: pixel?.choice || null, pixelVolumes: pixel?.volumes || null, pixelUnmapped,
    pastAdSets: past?.pastAdSets ?? null, pastRelevance: past?.relevance || null, productId,
    taggedProductNames: past?.names || null, objective, dailyBudgetCents, pinnedCampaignId, currency,
    customerLists, repeatRatePct: market?.repeatRatePct ?? null,
  });
  if (integration) progress.done("past", past ? L.past.found(accountSection.past) : "Couldn't read past campaigns");

  let economics = buildEconomicsSection(null);
  if (productRow) {
    const budget = dailyBudgetCents ? formatMoney(dailyBudgetCents, currency) : null;
    /**
     * ⚠️ THE PRICING ROW OPENS ONCE THE LOOKUPS ARE BACK. Dogfood 2026-09-29: it used to open
     * first and spin for exactly as long as the benchmark rows it waits on, so an owner saw
     * three spinners for two pieces of work and read it as stuck. The lookups have their own
     * rows; this one is the arithmetic on what they found.
     */
    const priced = await pricing;
    economics = await tracked(progress, { key: "economics", label: L.economics.start(objectives.map(resultNoun), budget), found: L.economics.found, fallback: buildEconomicsSection(null, { reason: "pricing_failed" }) },
      async () => {
        if (priced.err) throw priced.err;
        return buildEconomicsSection(priced.options, { goal: intake.goal });
      });
  }

  const sections = {
    product: buildProductSection(productRow, { currency, statedLtvCents: market?.statedLtvCents, statedLtvAt: market?.statedLtvAt }),
    brand,
    facts: buildFactsSection(factRows),
    page: buildPageSection({ url, audit: pageRes?.audit || null, reused: Boolean(pageRes?.reused), scrapedPages: brandKit?.scraped_pages, priceCents: productRow?.price_cents, currency }),
    account: accountSection,
    economics,
    past_campaigns: pastCampaigns,
    history: priorKnowledge ? { campaign_count: priorKnowledge.campaign_count, last_run_date: priorKnowledge.last_run_date, economics: priorKnowledge.economics, creative: priorKnowledge.creative } : null,
    creatives,
  };
  const { gaps, blindTo } = deriveGaps(sections, { intake });
  // The product's own details were asked in the product step before this ran.
  const questions = gaps.filter((g) => !PRODUCT_GAP_IDS.includes(g.id));
  return { sections, gaps: questions, blindTo, cacheUpdates: cacheIo.cacheUpdates, progressRows: progress.rows() };
}
