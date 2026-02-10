/**
 * V2 Creative Pipeline — Main Entry Point
 *
 * generateCreatives() is the single public function for batch ad generation.
 * Orchestrates: classify → plan → assemble → quality check → upload.
 */

import { buildBrandKitFromBrandingId } from "@/lib/brand";
import { CANVAS_FORMATS, GENERATION_VERSION, QUALITY } from "./config";
import { classifyProductImage } from "./images/classify";
import { planCreative } from "./creative/plan";
import { assembleCreative } from "./assembly";
import { checkQuality } from "./quality";
import { applyFallback } from "./quality/fallback";

/**
 * Fetch a remote image URL into a Buffer.
 */
async function fetchImageBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed (${res.status}): ${url}`);
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

/**
 * @typedef {Object} GenerateOptions
 * @property {string} brandingId
 * @property {string} productImageUrl — URL of the product image to feature
 * @property {string} [logoUrl]
 * @property {string[]} angles — e.g. ["benefit", "social_proof", "promo"]
 * @property {number} [numPerAngle=1]
 * @property {string} [format="square"]
 * @property {string} [productDescription]
 */

/**
 * @typedef {Object} CreativeResult
 * @property {string} id — generated_ads row UUID
 * @property {string} imageUrl — public Supabase URL
 * @property {string} storagePath
 * @property {number} width
 * @property {number} height
 * @property {Object} metadata
 */

/**
 * Generate N creatives across M angles.
 *
 * @param {GenerateOptions} opts
 * @param {Object} supabase — Supabase client
 * @param {string} userId
 * @returns {Promise<{ creatives: CreativeResult[], errors: { angle: string, error: string }[] }>}
 */
export async function generateCreatives(opts, supabase, userId) {
  const {
    brandingId,
    productImageUrl,
    logoUrl,
    angles,
    numPerAngle = 1,
    format = "square",
    productDescription,
  } = opts;

  const canvas = CANVAS_FORMATS[format] || CANVAS_FORMATS.square;
  const creatives = [];
  const errors = [];

  // ── Load brand kit ─────────────────────────────────────────────
  const brandKit = await buildBrandKitFromBrandingId(supabase, brandingId, userId);
  if (!brandKit) throw new Error("Brand kit not found or access denied");

  // ── Classify product image once ────────────────────────────────
  let productBuffer = null;
  let productType = "transparent";
  if (productImageUrl) {
    productBuffer = await fetchImageBuffer(productImageUrl);
    const classification = await classifyProductImage(productBuffer);
    productType = classification.type;
    console.log(`[V2] Product classified as: ${productType}`);
  }

  // ── Fetch logo once ────────────────────────────────────────────
  let logoBuffer = null;
  const resolvedLogoUrl = logoUrl || brandKit.logo_url;
  if (resolvedLogoUrl) {
    try {
      logoBuffer = await fetchImageBuffer(resolvedLogoUrl);
    } catch (err) {
      console.warn("[V2] Logo fetch failed:", err.message);
    }
  }

  // ── Generate per angle ─────────────────────────────────────────
  const usedTemplates = [];

  for (const angle of angles) {
    for (let i = 0; i < numPerAngle; i++) {
      try {
        const result = await generateSingleCreative({
          brandKit,
          angle,
          format,
          canvas,
          productType,
          productBuffer,
          productImageUrl,
          productDescription,
          logoBuffer,
          resolvedLogoUrl: resolvedLogoUrl,
          excludeTemplates: usedTemplates,
          supabase,
          userId,
        });

        creatives.push(result);
        if (result.metadata?.templateId) {
          usedTemplates.push(result.metadata.templateId);
        }
      } catch (err) {
        console.error(`[V2] Failed for angle=${angle} #${i}:`, err.message);
        errors.push({ angle, error: err.message });
      }
    }
  }

  console.log(`[V2] Generated ${creatives.length} creatives, ${errors.length} errors`);
  return { creatives, errors };
}

/**
 * Generate a single creative with quality-check loop.
 */
async function generateSingleCreative({
  brandKit,
  angle,
  format,
  canvas,
  productType,
  productBuffer,
  productImageUrl,
  productDescription,
  logoBuffer,
  resolvedLogoUrl,
  excludeTemplates,
  supabase,
  userId,
}) {
  // ── 1. Plan ────────────────────────────────────────────────────
  let spec = await planCreative({
    brandKit,
    angle,
    format,
    productType,
    productDescription,
    excludeTemplates,
  });

  // Attach runtime data to spec
  spec.productType = productType;
  spec.productBuffer = productBuffer;
  spec.productImageUrl = productImageUrl;
  spec.logoBuffer = logoBuffer;
  spec.logoUrl = resolvedLogoUrl;
  spec.brandKit = brandKit;

  // ── 2. Assemble + quality loop ─────────────────────────────────
  let buffer = null;
  let productBox = null;
  let qualityResult = null;

  for (let attempt = 0; attempt <= QUALITY.maxFallbackAttempts; attempt++) {
    const assembled = await assembleCreative(spec, canvas);
    buffer = assembled.buffer;
    productBox = assembled.productBox;

    qualityResult = await checkQuality(buffer, spec, canvas, { productBox });

    if (qualityResult.passed) break;

    console.log(`[V2] Quality failed (attempt ${attempt + 1}):`, qualityResult.failures.map((f) => f.check).join(", "));

    if (attempt < QUALITY.maxFallbackAttempts) {
      const fixedSpec = applyFallback(spec, qualityResult.failures, attempt);
      if (fixedSpec) {
        spec = fixedSpec;
      } else {
        break; // No more fallbacks possible
      }
    }
  }

  // ── 3. Create DB record ────────────────────────────────────────
  const { data: adRow, error: insertErr } = await supabase
    .from("generated_ads")
    .insert({
      user_id: userId,
      original_prompt: `v2:${angle}`,
      status: "generating",
      image_width: canvas.width,
      image_height: canvas.height,
      generation_version: GENERATION_VERSION,
      branding_id: brandKit.id,
      pipeline_data: {
        version: GENERATION_VERSION,
        angle,
        templateId: spec.templateId,
        bgClass: spec.bgClass,
        bgConfig: spec.bgConfig,
        copy: spec.copy,
        fonts: spec.fonts,
        productType,
        qualityScore: qualityResult?.score ?? 0,
        qualityChecks: qualityResult?.failures?.length === 0,
      },
      copy_data: spec.copy,
    })
    .select("id")
    .single();

  if (insertErr) throw new Error(`DB insert failed: ${insertErr.message}`);
  const adId = adRow.id;

  // ── 4. Upload to Supabase storage ─────────────────────────────
  // Path must start with userId/ to satisfy RLS policy on ads bucket
  const storagePath = `${userId}/ad_${adId}_v2.png`;

  const { error: uploadErr } = await supabase.storage
    .from("ads")
    .upload(storagePath, buffer, {
      contentType: "image/png",
      upsert: true,
    });

  if (uploadErr) throw new Error(`Storage upload failed: ${uploadErr.message}`);

  // Get public URL
  const { data: urlData } = supabase.storage.from("ads").getPublicUrl(storagePath);
  const imageUrl = urlData?.publicUrl || "";

  // ── 5. Update DB with final URL ───────────────────────────────
  await supabase
    .from("generated_ads")
    .update({
      status: "generated",
      image_url: imageUrl,
      storage_path: storagePath,
    })
    .eq("id", adId);

  return {
    id: adId,
    imageUrl,
    storagePath,
    width: canvas.width,
    height: canvas.height,
    metadata: {
      angle,
      templateId: spec.templateId,
      bgClass: spec.bgClass,
      copy: spec.copy,
      qualityScore: qualityResult?.score ?? 0,
    },
  };
}
