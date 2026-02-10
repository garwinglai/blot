/**
 * Creative Assembly — the core image pipeline.
 *
 * Takes a fully-specified CreativeSpec and produces a final PNG buffer.
 * Zero AI calls — everything is deterministic Sharp compositing.
 *
 * Layer stack (bottom → top):
 *   0. Background (flat / gradient / surface / studio / lifestyle)
 *   1. Product shadow
 *   2. Product image
 *   3. Text layers (headline + subhead as full-canvas overlays at 0,0)
 *   4. Logo
 */

import sharp from "sharp";
import { BG_CLASS, resolveBackground } from "../backgrounds/index";
import { prepareLifestyleBackground } from "./background";
import { placeProduct } from "./product";
import { renderHeadline, renderSubhead } from "./text";
import { placeLogo } from "./logo";

/**
 * Fetch a remote image URL into a Buffer.
 * @param {string} url
 * @returns {Promise<Buffer>}
 */
async function fetchImageBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed (${res.status}): ${url}`);
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

/**
 * Assemble a complete ad creative from a spec.
 *
 * @param {Object} spec — CreativeSpec
 * @param {string} spec.templateId
 * @param {Object} spec.template — resolved template object
 * @param {string} spec.bgClass
 * @param {Object} spec.bgConfig
 * @param {Object} spec.copy — { headline: { text, color, emphasisWord, emphasisColor }, subhead: { text, color } }
 * @param {string} spec.productImageUrl
 * @param {string} spec.productType — "transparent" | "full_scene"
 * @param {Buffer} [spec.productBuffer] — pre-fetched product image (optional)
 * @param {string} [spec.logoUrl]
 * @param {Buffer} [spec.logoBuffer]
 * @param {Object} spec.fonts — { headline: string, subhead: string }
 * @param {{ width: number, height: number }} canvas
 * @returns {Promise<{ buffer: Buffer, productBox: Object|null }>}
 */
export async function assembleCreative(spec, canvas) {
  const { width, height } = canvas;
  const template = spec.template;
  const regions  = template.regions;

  console.log(`[Assembly] Starting — template=${spec.templateId}, bg=${spec.bgClass}, ${width}x${height}`);

  // ── 0. Background ──────────────────────────────────────────────
  let bgBuffer;

  if (spec.bgClass === BG_CLASS.LIFESTYLE_CROP || spec.productType === "full_scene") {
    // Product photo IS the background
    const productBuf = spec.productBuffer || await fetchImageBuffer(spec.productImageUrl);
    bgBuffer = await prepareLifestyleBackground(productBuf, canvas, {
      overlayOpacity: spec._overlayOpacity,
    });
  } else {
    bgBuffer = await resolveBackground({
      bgClass: spec.bgClass,
      bgConfig: spec.bgConfig,
      canvas,
    });
  }

  // ── Collect composite layers ───────────────────────────────────
  const layers = [];

  // ── 1–2. Product (shadow + image) — only for transparent cutouts with an actual image
  let productBox = null;
  if (spec.productType === "transparent" && regions.product && (spec.productBuffer || spec.productImageUrl)) {
    const productBuf = spec.productBuffer || await fetchImageBuffer(spec.productImageUrl);
    const productResult = await placeProduct(productBuf, regions.product, canvas);
    layers.push(...productResult.layers);
    productBox = productResult.productBox;
  }

  // ── 3. Text layers ─────────────────────────────────────────────
  if (spec.copy?.headline?.text && regions.headline) {
    const headlineBuf = await renderHeadline({
      text:           spec.copy.headline.text,
      font:           spec.fonts?.headline || "Inter",
      color:          spec.copy.headline.color || "#FFFFFF",
      emphasisWord:   spec.copy.headline.emphasisWord,
      emphasisColor:  spec.copy.headline.emphasisColor,
      shadow:         spec.copy.headline.shadow || false,
      region:         regions.headline,
      canvas,
    });
    layers.push({ input: headlineBuf, top: 0, left: 0 });
  }

  if (spec.copy?.subhead?.text && regions.subhead) {
    const subheadBuf = await renderSubhead({
      text:   spec.copy.subhead.text,
      font:   spec.fonts?.subhead || "Inter",
      color:  spec.copy.subhead.color || "rgba(255,255,255,0.85)",
      shadow: spec.copy.subhead.shadow || false,
      region: regions.subhead,
      canvas,
    });
    layers.push({ input: subheadBuf, top: 0, left: 0 });
  }

  // ── 4. Logo ────────────────────────────────────────────────────
  if (regions.logo) {
    try {
      const logoBuf = spec.logoBuffer || (spec.logoUrl ? await fetchImageBuffer(spec.logoUrl) : null);
      if (logoBuf) {
        const logoLayer = await placeLogo(logoBuf, regions.logo, canvas);
        if (logoLayer) layers.push(logoLayer);
      }
    } catch (err) {
      console.warn("[Assembly] Logo placement skipped:", err.message);
    }
  }

  // ── Final composite ────────────────────────────────────────────
  const finalBuffer = await sharp(bgBuffer)
    .composite(layers)
    .png()
    .toBuffer();

  console.log(`[Assembly] Done — ${layers.length} layers composited`);

  return { buffer: finalBuffer, productBox };
}
