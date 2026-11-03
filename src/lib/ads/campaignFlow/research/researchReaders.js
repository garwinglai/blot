/**
 * The I/O behind campaign research. Each reader wraps an existing loader so the
 * orchestrator stays testable with fakes and nothing is fetched two different ways.
 *
 * Past ad sets go through the conversation's `past_meta_ad_sets` cache section (6h),
 * the page through resolvePageAudit's 7-day reuse window, and pixel counts through
 * the owner's own event mapping, never raw event names.
 */
import { resolveAdAccount } from "@/lib/ads/meta/resolveAdAccount";
import { loadDraftsForPlans } from "@/lib/ads/cohortDraft/draftStore";
import { resolvePixelChoiceForUser, PIXEL_STATE } from "@/lib/ads/pixel/resolvePixelChoice";
import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { getPixelVolumes } from "@/services/meta/pixelVolumeCache";
import { standardEventVolumes, eventsFromVolumes } from "@/lib/ads/pixel/pixelEventMap";
import { loadPastMetaAdSets } from "@/lib/ai/agents/strategist/loaders/tier2Loaders";
import { loadSection, TTL } from "@/lib/ai/agents/strategist/contextCache";
import { relevanceMatcher } from "@/lib/ai/agents/strategist/relevanceMatcher";
import { resolvePageAudit, loadAuditProduct, loadAuditBusiness } from "@/services/analysis/onDemand/pageAuditStore";
import { PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { ROUTINE_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { meterForLLM } from "@/lib/billing/credits";
import { deriveBrandRecognition } from "@/lib/ads/business/deriveBrandRecognition";
import { fetchPriorKnowledgeForProduct } from "@/services/analysis/fetchPriorKnowledge";
import { toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { loadAudiences } from "@/lib/ai/agents/strategist/loaders/audiencesLoader";
import { loadBusinessFacts } from "@/services/brand/businessFacts";

const PRODUCT_COLUMNS = "id, title, description, product_type, price_cents, aov_cents, customer_value_cents, margin_percent, product_url, units_sold_30d";

export const defaultReaders = {
  /** What Blot knows about the business (business_facts), the ad step's material. */
  loadFacts: ({ supabase, businessId, productId }) => loadBusinessFacts(supabase, { businessId, productId }),

  async loadProduct({ supabase, userId, productId }) {
    const { data } = await supabase.from("products").select(PRODUCT_COLUMNS)
      .eq("id", productId).eq("user_id", userId).maybeSingle();
    return data || null;
  },

  resolveAccount: ({ supabase, userId, preferredAdAccountId }) =>
    resolveAdAccount({ supabase, userId, preferredAdAccountId }),

  async readPixel({ supabase, userId, integration }) {
    const choice = await resolvePixelChoiceForUser({ supabase, userId, integration, listPixels: getPixelsForAdAccount });
    if (choice.state !== PIXEL_STATE.READ) return { choice, volumes: null };
    const md = integration.metadata || {};
    const raw = await getPixelVolumes({
      supabase, integrationId: integration.id, accessToken: integration.access_token, pixelId: choice.pixelId, metadata: md,
    });
    return { choice, volumes: raw ? standardEventVolumes(eventsFromVolumes(raw), md.pixel_event_map || null, choice.pixelId) : null };
  },

  loadPastAdSets: ({ supabase, userId, integration, cache, cacheUpdates }) => loadSection({
    cache, updates: cacheUpdates, section: "past_meta_ad_sets", ttlMs: TTL.past_meta_ad_sets,
    loader: () => loadPastMetaAdSets({ supabase, userId, adAccountId: integration.ad_account_id, cache, cacheUpdates }),
  }).then((r) => r.data),

  matchRelevance: ({ pastAdSets, intent, cache, cacheUpdates }) =>
    relevanceMatcher({ pastAdSets, newCampaignIntent: intent, cache, cacheUpdates }),

  async readPage({ supabase, userId, url, productId, objective }) {
    const [product, business] = await Promise.all([
      loadAuditProduct(supabase, userId, productId).catch(() => null),
      loadAuditBusiness(supabase, userId).catch(() => null),
    ]);
    return resolvePageAudit({
      supabase, userId, url, product, productId, business, objective,
      meter: meterForLLM({ userId, supabase }, "page_audit"),
      situation: PAGE_SITUATIONS.PRE_LAUNCH,
      speedWait: ROUTINE_WAIT_MS,
    });
  },

  /** Confirmed tax, brand recognition and stated lifetime value, the inputs pricing needs. */
  async loadMarket({ supabase, userId }) {
    const [{ data: profile }, { data: econ }] = await Promise.all([
      supabase.from("business_profiles").select("campaign_defaults").eq("user_id", userId).maybeSingle(),
      supabase.from("business_economics")
        .select("monthly_revenue_cents, monthly_order_count, repeat_purchase_rate_pct, ltv_cents, updated_at")
        .eq("user_id", userId).maybeSingle(),
    ]);
    return {
      tax: profile?.campaign_defaults?.market?.tax || null,
      brandRecognition: deriveBrandRecognition({
        monthlyRevenueCents: econ?.monthly_revenue_cents ?? null,
        monthlyOrderCount: econ?.monthly_order_count ?? null,
        repeatRatePct: econ?.repeat_purchase_rate_pct != null ? Number(econ.repeat_purchase_rate_pct) : null,
      }),
      statedLtvCents: econ?.ltv_cents ?? null,
      // When it was last saved, so Blot can say where a lifetime value came from (productSection).
      statedLtvAt: econ?.ltv_cents ? econ?.updated_at || null : null,
      repeatRatePct: econ?.repeat_purchase_rate_pct != null ? Number(econ.repeat_purchase_rate_pct) : null,
    };
  },

  /**
   * The angles this product's past campaigns ran, from campaigns Blot actually built (launched
   * or not). Campaigns only: a conversation that never built one says nothing here.
   */
  async loadPastCampaignAngles({ supabase, userId, productId }) {
    const { data: plans } = await supabase.from("campaign_plans").select("id, created_at, status")
      .eq("user_id", userId).eq("plan_data->product_focus->>product_id", productId)
      .order("created_at", { ascending: false }).limit(8);
    if (!plans?.length) return null;
    const drafts = await loadDraftsForPlans(supabase, userId, plans.map((p) => p.id));
    const byPlan = new Map((drafts || []).map((d) => [d.plan_id, Array.isArray(d.creatives) ? d.creatives : []]));
    const campaigns = plans.map((p) => {
      const angles = new Map();
      for (const box of byPlan.get(p.id) || []) {
        const a = box?.angle;
        if (a?.label && !angles.has(a.label)) angles.set(a.label, { angle: a.label, hook: a.hook || null, motivation: a.angle_strategy || null });
      }
      return { built_on: String(p.created_at).slice(0, 10), status: p.status, angles: [...angles.values()] };
    }).filter((c) => c.angles.length);
    return campaigns.length ? campaigns : null;
  },

  /** Their uploaded customer lists and the Meta audiences made from them. Null when none. */
  loadCustomerLists: ({ supabase, userId }) => loadAudiences({ supabase, userId }),

  loadPriorKnowledge: ({ supabase, userId, productId, objective }) =>
    fetchPriorKnowledgeForProduct({ adminClient: supabase, userId, productId, objective: objective ? toMetaObjective(objective) : null }),

  async loadProductNames({ supabase, userId, ids }) {
    if (!ids?.length) return null;
    const { data } = await supabase.from("products").select("id, title").eq("user_id", userId).in("id", ids);
    return new Map((data || []).map((p) => [p.id, p.title]));
  },
};
