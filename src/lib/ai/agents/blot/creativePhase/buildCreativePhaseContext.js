/**
 * buildCreativePhaseContext — curated context for creative-phase prompts.
 *
 * Mirrors loadStrategistContext's pattern but optimized for copy generation:
 * voice anchors are ordered by authority, sparse sources are skipped, and
 * gaps are surfaced so the prompt branches on "be careful here."
 *
 * Output shape:
 *   {
 *     business: { name, industry, target_audience, source_url },
 *     brand:    { voice, tone_descriptors, examples[], pain_points,
 *                 use_cases, story, positioning, value_props, words_to_avoid,
 *                 ad_guidance, restricted_topics, visual: {...} },
 *     product:  { id, title, description, price_cents, aov_cents, margin_pct,
 *                 product_url, review_summary } | null,
 *     plan:     { id, objective, hypothesis, target_cpa_cents,
 *                 break_even_cpa_cents, awareness_level } | null,
 *     economics: { ltv_cents, repeat_rate_pct, return_rate_pct } | null,
 *     voice_anchors: [           // ordered, highest authority first
 *       { type: "brand_voice_examples", examples: [...] },
 *       { type: "reviews", reviews: [...] },
 *       { type: "past_winners", winning_angles, losing_angles, insights },
 *       { type: "landing_page", excerpts: [...] },
 *       { type: "product_description", text },
 *       { type: "brand_voice", rules, tone },
 *     ],
 *     assets:    [{ id, source_url, asset_category, description, is_logo }],
 *     gaps:      ["no_reviews", "first_campaign", "sparse_brand_voice", ...],
 *     budget_math: { days_per_ad, status, max_ads_for_30d, message } | null,
 *   }
 */

import { pickTopReviews } from "./curation/pickTopReviews";
import { extractScrapedExcerpts } from "./curation/extractScrapedExcerpts";
import { summarizeWinningAngles } from "./curation/summarizeWinningAngles";
import { computeLearningTimeline } from "./budgetMath";
import { getPlanProduct, getPlanProductForCreative, getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";
import { resolveMarket } from "@/lib/ads/business/marketProfile";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";

export async function buildCreativePhaseContext({
  supabase,
  userId,
  brandKit,
  plan,
  product = null,
  proposed = null,           // { ad_count, daily_budget_cents, target_cpa_cents }
}) {
  if (!supabase || !userId) {
    throw new Error("buildCreativePhaseContext: supabase + userId required");
  }

  // Fall back to the plan's own product when the caller didn't pass one. Every
  // caller used to read a plan_data key that nothing writes, so `product` was
  // always null here and ctx.product with it. Resolving from the plan at the
  // root means one place has to be right instead of seven.
  const resolvedProduct = product || getPlanProductForCreative(plan?.plan_data);
  const productId = resolvedProduct?.id || getPlanProduct(plan?.plan_data)?.product_id || null;
  const [reviews, learnings, liveDescription, market] = await Promise.all([
    loadProductReviews(supabase, userId, productId),
    loadProductLearnings(supabase, userId, productId),
    loadProductDescription(supabase, userId, productId),
    loadMarket(supabase, userId, plan?.plan_data),
  ]);

  // The plan snapshot (plan_data.product_focus) can predate description
  // capture, so pull the live description from the products table. This is
  // the primary product grounding for both angle proposals and ad copy —
  // without it the generator only knows the product's title.
  const groundedProduct = resolvedProduct
    ? { ...resolvedProduct, description: resolvedProduct.description || liveDescription || null }
    : (liveDescription ? { id: productId, description: liveDescription } : null);

  const topReviews = pickTopReviews(reviews, { maxN: 10 });
  const scrapedExcerpts = extractScrapedExcerpts(brandKit?.scraped_pages || []);
  const pastWinners = summarizeWinningAngles(learnings);

  const voiceAnchors = assembleVoiceAnchors({
    brandKit, product: groundedProduct, topReviews, scrapedExcerpts, pastWinners,
  });

  const gaps = detectGaps({ brandKit, topReviews, scrapedExcerpts, pastWinners, product: groundedProduct });

  const budgetMath = proposed
    ? computeLearningTimeline({
        ad_count: proposed.ad_count,
        daily_budget_cents: proposed.daily_budget_cents,
        target_cpa_cents: proposed.target_cpa_cents,
      })
    : null;

  return {
    business: {
      name: brandKit?.business_name || null,
      industry: brandKit?.industry || null,
      // What the business actually sells, in a sentence. formatBrandContext has
      // always had a line for this and the creative path never filled it, so the
      // copy model knew the industry ("Technology & SaaS") but not the product.
      // It is also the only grounding a replication has when it is told to
      // "rewrite this text block to suit this product".
      description: brandKit?.business_description || null,
      target_audience: brandKit?.target_audience || null,
      source_url: brandKit?.website_url || null,
    },
    // Which country this campaign buys, what currency its money is in, whether
    // the price carries tax, and which language the ad should be WRITTEN in.
    // Every one of those was implicitly US-and-English before. See
    // lib/ads/business/marketProfile.js — the two the owner must confirm stay
    // inert until they do.
    market,
    brand: {
      voice: brandKit?.brand_voice || [],
      tone_descriptors: brandKit?.tone_descriptors || [],
      voice_examples: brandKit?.brand_voice_examples || [],
      pain_points: brandKit?.pain_points || null,
      use_cases: brandKit?.use_cases || null,
      story: brandKit?.brand_story || null,
      positioning: brandKit?.positioning_notes || null,
      value_props: brandKit?.value_props || [],
      words_to_avoid: brandKit?.words_to_avoid || [],
      ad_guidance: brandKit?.ad_guidance || null,
      restricted_topics: brandKit?.restricted_topics || null,
      visual: {
        colors: brandKit?.colors || [],
        typography: brandKit?.typography || [],
        visual_style_tags: brandKit?.visual_style_tags || [],
        photography_style: brandKit?.photography_style || null,
        visual_profile: brandKit?.visual_profile || null,
        logo_url: brandKit?.logo_url || null,
        homepage_screenshot_url: brandKit?.homepage_screenshot_url || null,
      },
    },
    product: groundedProduct ? {
      id: groundedProduct.id,
      title: groundedProduct.title,
      description: groundedProduct.description || null,
      price_cents: groundedProduct.price_cents ?? null,
      aov_cents: groundedProduct.aov_cents ?? null,
      margin_pct: groundedProduct.margin_percent ?? null,
      product_url: groundedProduct.product_url || null,
      review_summary: groundedProduct.review_summary || null,
    } : null,
    plan: plan ? {
      id: plan.id,
      // The campaign objective (short format: SALES / LEADS / TRAFFIC /
      // AWARENESS / ENGAGEMENT). Drives the creative posture — what the ad is
      // trying to make happen (a purchase vs a click vs recall), the CTA set,
      // and the visual goal. Without it the copy/image prompts assumed a
      // purchase funnel for every objective. Null → posture defaults to SALES.
      objective: plan.plan_data?.objective || null,
      // The confirmed OFFER (the deal). This is the strategic decision that
      // reached the brief + economics but never the ad copy — the promo showed
      // on the plan and vanished from the ads. Carrying its buyer-facing message
      // here lets generation put the offer in the copy + CTA. Null = full price.
      offer: readCreativeOffer(plan.plan_data?.offer),
      hypothesis: plan.plan_data?.hypothesis || null,
      target_cpa_cents: plan.plan_data?.economics?.target_cpa_cents
        || proposed?.target_cpa_cents
        || null,
      break_even_cpa_cents: plan.plan_data?.economics?.break_even_cpa_cents || null,
      // ⚠️ A SEPARATE ORPHAN FROM THE ANGLE-LEVEL ONE, AND STILL ALWAYS NULL.
      // Nothing writes plan_data.hypothesis.awareness_level — 0 of 15 live plans
      // carry it. This is the PLAN's awareness, distinct from the per-angle
      // `awareness` that was just un-broken, and it has never had a writer. Left in
      // place rather than half-fixed: giving the plan an awareness is a strategy
      // decision, not a rename. Do not trust this field until something sets it.
      awareness_level: plan.plan_data?.hypothesis?.awareness_level || null,
    } : null,
    economics: brandKit ? {
      ltv_cents: brandKit?.ltv_cents ?? null,
      repeat_rate_pct: brandKit?.repeat_rate_pct ?? null,
      return_rate_pct: brandKit?.return_rate_pct ?? null,
    } : null,
    voice_anchors: voiceAnchors,
    assets: (brandKit?.assets || []).map((a) => ({
      id: a.id,
      source_url: a.source_url || null,
      asset_category: a.asset_category || null,
      description: a.description || null,
      is_logo: !!a.is_logo,
    })),
    gaps,
    budget_math: budgetMath,
  };
}

/**
 * Curate the plan's confirmed offer down to what CREATIVE generation needs: the
 * buyer-facing description (written to read verbatim in the ad), its type,
 * whether it's new-customers-only (so the copy stays honest), and WHICH AD it
 * belongs to. The offer's economics live on the plan for the analyzer/brief —
 * the creative only needs the message. Null when there's no offer or no usable
 * description.
 *
 * ⚠️ EVERY FIELD GENERATION NEEDS HAS TO SURVIVE THIS CURATION. This is the
 * object that becomes `ctx.plan.offer`, so a field dropped here is a field the
 * copywriter never sees, however carefully the plan recorded it.
 */
export function readCreativeOffer(offer) {
  const description = typeof offer?.description === "string" ? offer.description.trim() : "";
  if (!description) return null;
  return {
    type: offer.type || null,
    description,
    // The plan schema writes `new_customer_only` (singular). Both are read
    // because older plan rows carry the plural spelling this file used to emit.
    new_customer_only: !!(offer.new_customer_only || offer.new_customers_only),
    // Null = campaign-wide, which is the default and right for a real promotion.
    // A number pins the deal to that one ad so the other angles stay a test.
    applies_to_ad_index: Number.isInteger(offer.applies_to_ad_index)
      ? offer.applies_to_ad_index
      : null,
  };
}

function assembleVoiceAnchors({ brandKit, product, topReviews, scrapedExcerpts, pastWinners }) {
  const anchors = [];

  if ((brandKit?.brand_voice_examples || []).length > 0) {
    anchors.push({
      type: "brand_voice_examples",
      authority: "highest",
      examples: brandKit.brand_voice_examples,
    });
  }
  if (topReviews.length > 0) {
    anchors.push({ type: "reviews", authority: "high", reviews: topReviews });
  }
  if (pastWinners && (pastWinners.winning_angles.length > 0 || pastWinners.creative_insights.length > 0)) {
    anchors.push({ type: "past_winners", authority: "high", ...pastWinners });
  }
  if (scrapedExcerpts.length > 0) {
    anchors.push({ type: "landing_page", authority: "medium", excerpts: scrapedExcerpts });
  }
  if (product?.description) {
    anchors.push({ type: "product_description", authority: "medium", text: product.description });
  }
  if ((brandKit?.brand_voice || []).length > 0 || (brandKit?.tone_descriptors || []).length > 0) {
    anchors.push({
      type: "brand_voice",
      authority: "baseline",
      rules: brandKit?.brand_voice || [],
      tone: brandKit?.tone_descriptors || [],
    });
  }
  return anchors;
}

function detectGaps({ brandKit, topReviews, scrapedExcerpts, pastWinners, product }) {
  const gaps = [];
  if (topReviews.length === 0) gaps.push("no_reviews");
  if (!pastWinners || pastWinners.campaign_count === 0) gaps.push("first_campaign");
  if (scrapedExcerpts.length === 0) gaps.push("no_scraped_pages");
  if ((brandKit?.brand_voice || []).length === 0 && (brandKit?.brand_voice_examples || []).length === 0) {
    gaps.push("sparse_brand_voice");
  }
  if (!product?.description) gaps.push("no_product_description");
  if (!(brandKit?.assets || []).length) gaps.push("no_assets");
  return gaps;
}

/**
 * The market this creative is FOR. Reads the two rows that carry it: the saved
 * answers on business_profiles.campaign_defaults, and the Meta integration whose
 * currency Meta itself reported at connect time.
 *
 * Never throws — a creative build must not fail because a market could not be
 * read. Degrades to the historical default (US, USD, no tax, English).
 */
async function loadMarket(supabase, userId, planData) {
  try {
    const [profileRes, integrationRes] = await Promise.all([
      supabase
        .from("business_profiles")
        .select("campaign_defaults, country")
        .eq("user_id", userId)
        .maybeSingle(),
      // ⚠️ NOT .maybeSingle() — there is one row PER connected ad account, so a
      // user with two would error out of a query that expects at most one.
      rowsForUser(supabase, userId, "ad_account_id, metadata"),
    ]);
    return resolveMarket({
      campaignDefaults: profileRes?.data?.campaign_defaults || null,
      // The plan's own account, then the default. `.limit(1)` read an arbitrary
      // account, so a EUR business could get a USD business's currency.
      integration: accountRowFor(integrationRes?.data, getPlanAdAccountId(planData)),
      planData: planData || null,
      profileCountry: profileRes?.data?.country || null,
    });
  } catch (err) {
    console.warn("[creativePhase/loadMarket]", err.message);
    return resolveMarket({});
  }
}

async function loadProductDescription(supabase, userId, productId) {
  if (!productId) return null;
  try {
    const { data } = await supabase
      .from("products")
      .select("description")
      .eq("user_id", userId)
      .eq("id", productId)
      .maybeSingle();
    return data?.description?.trim() || null;
  } catch (err) {
    console.warn("[creativePhase/loadProductDescription]", err.message);
    return null;
  }
}

async function loadProductReviews(supabase, userId, productId) {
  if (!productId) return [];
  try {
    const { data } = await supabase
      .from("product_reviews")
      .select("rating, body, reviewer_name, reviewer_verified, reviewed_at")
      .eq("user_id", userId)
      .eq("product_id", productId)
      .order("reviewed_at", { ascending: false, nullsFirst: false })
      .limit(50);
    return data || [];
  } catch (err) {
    console.warn("[creativePhase/loadProductReviews]", err.message);
    return [];
  }
}

async function loadProductLearnings(supabase, userId, productId) {
  if (!productId) return [];
  try {
    const { data } = await supabase
      .from("product_learnings")
      .select("created_at, winning_angles, losing_angles, creative_insights, blot_assessment, blot_next_recommendation, campaign_number")
      .eq("user_id", userId)
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(20);
    return data || [];
  } catch (err) {
    console.warn("[creativePhase/loadProductLearnings]", err.message);
    return [];
  }
}
