/**
 * generateOneCreative — draws ONE box's ad for the campaign build (buildCohortCreatives).
 *
 * ⚠️ ONLY AN AD THE ONE WRITER WROTE IS DRAWN (migration item 6, 2026-10-05). The box's v2 angle
 * carries the picture and its words written together, so the drawing is renderV2Creative and
 * nothing else; the old art director, shot rotation and copy pass are gone. A box with no v2 idea
 * (or one written for the old layout route, with no image prompt) comes back `not_written`. The owner's own finished image (as-is)
 * draws nothing and only gets its copy written.
 *
 * Returns { imageResult, generatedCopy, instruction } or { error }. `instruction` is the exact
 * text the image model received.
 */
import { formatMoney } from "@/lib/utils/money";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { hexes } from "@/lib/ads/creative/brandColors";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { getPlanProduct } from "@/lib/ads/plan/planAccessors";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { meterFor } from "@/lib/billing/credits";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateSingleAd } from "./generateSingleAd";
import { logEvent } from "@/lib/utils/eventLog";
import { DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { fontFamilies } from "@/lib/brand/fontFamilies";
import { isDrawable } from "@/lib/ads/creative/v2/flag";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { objectiveCta } from "@/lib/ads/creative/objectiveCta";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { buildAdProfile } from "@/lib/ads/creative/v2/adProfile";

/** The same image, signed urls aside (their token rotates on every resolve). Pure. */
export function sameImage(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  try {
    const ua = new URL(a); const ub = new URL(b);
    return ua.origin === ub.origin && ua.pathname === ub.pathname;
  } catch { return false; }
}

/** Meters every call this ad makes on the userId/supabase already on the args, from any entry. */
export async function generateOneCreative(args) {
  const userId = args?.userId ?? args?.ctx?.userId;
  const supabase = args?.supabase ?? args?.ctx?.supabase;
  return runWithUsageMeter(
    userId && supabase ? { userId, supabase, action: "creative" } : null,
    () => generateOneCreativeImpl(args),
  );
}

async function generateOneCreativeImpl({
  ctx, supabase, userId, plan, product = null, angle, adIndex, agreedCopy = null,
  productImageUrls = [], creativeCtx = null,
  useImageAsIs = false, // the owner's image is the finished ad: no drawing, only copy
  referenceAdUrls = [], // an ad to copy the look of, drawn with THIS product
  replicateExactly = false,
  // ⚠️ 4:5, NOT 1:1: portrait is the largest still footprint Meta gives in the feed and crops to square cleanly.
  aspectRatio = DEFAULT_AD_IMAGE_ASPECT,
}) {
  // The product photo is the base of every ad: the box's own, else the campaign's catalog photo.
  let referenceUrls = (productImageUrls || []).filter(Boolean);
  if (referenceUrls.length === 0) {
    const fallbackProductId = product?.product_id || product?.id || getPlanProduct(plan?.plan_data)?.product_id || null;
    const grounded = await fetchProductGrounding(supabase, userId, fallbackProductId);
    if (grounded?.image_url) referenceUrls = [grounded.image_url];
  }
  // ⚠️ THE REFERENCE CANNOT ALSO BE THE PRODUCT: an ad to copy that is the catalog photo itself
  // would be handed over twice. The reference is what the owner picked, so it stays.
  const referenceUrl = (referenceAdUrls || []).filter(Boolean)[0] || null;
  if (referenceUrl && sameImage(referenceUrls[0], referenceUrl)) referenceUrls = [];

  const ctxPromise = creativeCtx
    ? Promise.resolve(creativeCtx)
    : buildBrandKit(supabase, userId).then((brandKit) => buildCreativePhaseContext({ supabase, userId, brandKit, plan, product, proposed: null }));

  // Their own finished ad: nothing drawn, no credits spent on an image. It still ships with copy.
  if (useImageAsIs) {
    const generatedCopy = await generateSingleAd({ ctx: await ctxPromise, angle, adIndex: Number.isInteger(adIndex) ? adIndex : 0 });
    return { imageResult: { ok: true, url: (productImageUrls || [])[0] || null }, generatedCopy, instruction: null };
  }
  if (!isDrawable(angle)) return { error: "not_written" };

  const resolvedCtx = await ctxPromise;
  // The finished ad is looked at against the business's facts (drawAd).
  const productId = product?.product_id || product?.id || getPlanProduct(plan?.plan_data)?.product_id || null;
  // A failed read draws anyway: the look then checks the words and the product, without the facts.
  const research = readResearch(ctx?.conversation, { productId })
    || await buildBrandKit(supabase, userId).then((brandKit) => buildAdProfile({ supabase, userId, brandKit, productId })).catch(() => null);
  const v2 = await renderV2Creative({
    ad: { ...angle, ...(agreedCopy && { headline: agreedCopy.headline, primary_text: agreedCopy.primary_text, description: agreedCopy.description }) },
    brand: { name: resolvedCtx?.business?.name || null, color: hexes(resolvedCtx?.brand?.visual?.colors)?.[0] || null, fonts: fontFamilies(resolvedCtx?.brand?.visual?.typography) },
    logoUrl: await resolveBrandLogoUrl(supabase, userId),
    productUrls: referenceUrls,
    facts: [resolvedCtx?.product?.price_display, (resolvedCtx?.product?.price_cents > 0 ? formatMoney(resolvedCtx.product.price_cents, resolvedCtx?.market?.currency || "USD", { precision: "auto" }) : null), resolvedCtx?.offer?.description],
    quotes: await loadCustomerQuotes(supabase, { userId }),
    ctx, aspectRatio, meter: meterFor(ctx, "image"),
    reference: referenceUrl ? { url: referenceUrl, mode: replicateExactly ? "exact" : "like" } : null,
    research,
  });
  if (v2.overflow?.length) {
    logEvent({ level: "warn", source: "creative_v2", eventType: "layout_overflow", message: "A designed ad still had text outside its box after one rewrite.", context: { adIndex, overflow: v2.overflow }, userId }).catch(() => {});
  }
  // The box's copy and button are its agreed_copy (ctaFor at bind); the objective's button is the fallback.
  return { imageResult: v2.imageResult, generatedCopy: { cta: objectiveCta(plan?.plan_data?.objective || plan?.objective) }, instruction: v2.instruction };
}
