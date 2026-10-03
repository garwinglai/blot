/**
 * What the ad writer reads about a business, outside a campaign build.
 *
 * ⚠️ THE SAME PROFILE THE TEST GRADES (creativeEval builds its research here too). A campaign
 * conversation already holds its research (readResearch) and that wins. A chat with no campaign
 * gets the business in plain facts, the buyer, the voice, the product and how its past ads did,
 * read from the database in one go. No page scrape, no benchmarks: those are the build's, and
 * the owner is waiting on a picture.
 */
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { defaultReaders } from "@/lib/ads/campaignFlow/research/researchReaders";
import { buildBrandSection } from "@/lib/ads/campaignFlow/research/brandSection";
import { buildFactsSection } from "@/lib/ads/campaignFlow/research/factsSection";
import { buildProductSection } from "@/lib/ads/campaignFlow/research/productSection";

/** The history the creative scope reads: which arguments won and lost. Pure. */
const historyOf = (known) => (known ? { campaign_count: known.campaign_count, last_run_date: known.last_run_date, creative: known.creative } : null);

/**
 * @param {{ supabase, userId, brandKit, productId?: string|null, intake?: object, readers?: object }} args
 * @returns {Promise<{ gathered_at, intake, sections: { brand, facts, product, history } }>}
 */
export async function buildAdProfile({ supabase, userId, brandKit, productId = null, intake = {}, readers = defaultReaders }) {
  const io = { supabase, userId };
  const [row, factRows, known] = await Promise.all([
    productId ? readers.loadProduct({ ...io, productId }).catch(() => null) : null,
    brandKit?.business_id ? readers.loadFacts({ supabase, businessId: brandKit.business_id, productId }).catch(() => []) : [],
    productId ? readers.loadPriorKnowledge({ ...io, productId, objective: null }).catch(() => null) : null,
  ]);
  return {
    gathered_at: new Date().toISOString(),
    intake: { currency: "USD", ...intake },
    sections: {
      brand: buildBrandSection(brandKit),
      facts: buildFactsSection(factRows),
      product: row ? buildProductSection(row, { currency: intake.currency || "USD" }) : null,
      history: historyOf(known),
    },
  };
}

/** The campaign's own research when this chat is building one for this product, else the profile. */
export function researchForAd(ctx, productId) {
  return readResearch(ctx.conversation, { productId })
    || buildAdProfile({ supabase: ctx.supabase, userId: ctx.userId, brandKit: ctx.brandKit, productId });
}
