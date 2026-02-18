/**
 * fillImageRequest
 * Uses an LLM to produce a complete ImageRequest from user input.
 * Phase 2: replaces stub with AI-generated schema for prompt quality and wireframe-aware fills.
 */

import { generateTextWithFallback } from "@/lib/ai";
import { parseJsonFromResponse } from "@/lib/ads/pipeline/utils/jsonParser";
import { validateImageRequest, brandToImageRequestBrand } from "@/lib/ads/imageRequestSchema";
import wireframesConfig from "@/data/adWireframes.json";

export const ASPECT_TO_DIMENSIONS = {
  square: "1:1",
  portrait_4x5: "4:5",
  story: "9:16",
  landscape: "16:9",
};

const VALID_OBJECTIVES = ["awareness", "traffic", "leads", "conversions", "buyers"];
const VALID_DIMENSIONS = ["1:1", "4:5", "9:16", "16:9"];
const VALID_EDIT_TYPES = ["remove_background", "erase_object", "in_context_edit"];
const LAYOUT_ID_AUTO = "auto_layout";

/** Normalize edits so each has a valid type. Default to in_context_edit if missing. */
export function normalizeEdits(edits) {
  if (!Array.isArray(edits)) return [];
  return edits
    .filter((e) => e && typeof e === "object")
    .map((e) => ({
      type: VALID_EDIT_TYPES.includes(e.type) ? e.type : "in_context_edit",
      target: typeof e.target === "string" ? e.target : undefined,
    }));
}

/**
 * Get valid layout template IDs from adWireframes.
 * @returns {string[]}
 */
export function getValidLayoutIds() {
  return (wireframesConfig?.templates || []).map((t) => t.id) ?? [];
}

/**
 * Patch an existing ImageRequest with overrides (no LLM).
 * Use for fast-path updates when layout, dimensions, or other fields are explicitly provided.
 *
 * @param {Object} base - Existing ImageRequest
 * @param {Object} overrides - Partial overrides: layout_id?, dimensions?, copy?, objective?, edits?
 * @param {Object} [brand] - Brand object (from brandKit) to ensure brand is present
 * @returns {import("@/lib/ads/imageRequestSchema").ImageRequest}
 */
export function patchImageRequest(base, overrides, brand = null) {
  if (!base || typeof base !== "object") throw new Error("patchImageRequest: base is required");
  const validLayoutIds = getValidLayoutIds();
  const baseCopy = base.copy && typeof base.copy === "object" ? { ...base.copy } : {};
  const overrideCopy = overrides.copy && typeof overrides.copy === "object" ? overrides.copy : {};
  const merged = {
    ...base,
    layout_id: overrides.layout_id !== undefined
      ? overrides.layout_id === LAYOUT_ID_AUTO || validLayoutIds.includes(overrides.layout_id)
        ? overrides.layout_id
        : base.layout_id
      : base.layout_id,
    dimensions: overrides.dimensions !== undefined
      ? VALID_DIMENSIONS.includes(overrides.dimensions)
        ? overrides.dimensions
        : base.dimensions
      : base.dimensions,
    copy: { ...baseCopy, ...overrideCopy },
    objective: overrides.objective !== undefined
      ? VALID_OBJECTIVES.includes(overrides.objective)
        ? overrides.objective
        : base.objective
      : base.objective,
    edits: overrides.edits !== undefined
      ? normalizeEdits(overrides.edits)
      : Array.isArray(base.edits)
        ? base.edits
        : [],
  };
  if (brand) merged.brand = brand;
  return validateImageRequest(merged);
}

/**
 * Validate layout_id: must be "auto_layout" or a valid template id.
 * @param {string} layoutId
 * @returns {string} Valid layout_id
 */
export function resolveLayoutId(layoutId, userAspectRatio) {
  if (layoutId === LAYOUT_ID_AUTO || !layoutId) return LAYOUT_ID_AUTO;
  const validIds = getValidLayoutIds();
  if (validIds.includes(layoutId)) return layoutId;
  // Fallback: pick first template for user's aspect ratio
  const dimension = ASPECT_TO_DIMENSIONS[userAspectRatio] || "1:1";
  const match = (wireframesConfig?.templates || []).find((t) => t.aspectRatio === dimension);
  return match?.id ?? "sq_topText_bottomImage";
}

/**
 * Build assets array from image URLs.
 * First image = reference when editing; others = hero/product.
 */
function buildAssetsFromUrls(imageUrls = []) {
  return imageUrls.map((url, i) => ({
    url,
    role: i === 0 ? "reference" : "hero",
    is_reference: i === 0,
  }));
}

/**
 * Stub fallback when LLM fails.
 */
function buildStubImageRequest({ user_request, image_urls, dimensions, layout_id, brandKit }) {
  const assets = buildAssetsFromUrls(image_urls);
  return {
    prompt: `Ad creative: ${user_request || "Create an ad image based on user request"}`,
    hook: user_request || "Create ad creative",
    objective: "awareness",
    copy: { headline: "Your headline", subhead: "Your subhead", cta: "Learn More" },
    dimensions,
    layout_id,
    assets,
    brand: brandToImageRequestBrand(brandKit),
    edits: [],
  };
}

const FILL_SYSTEM_PROMPT = `You are an expert ad creative director. Your task is to produce a complete ImageRequest JSON for ad image generation.

RULES:
- Output ONLY valid JSON. No markdown, no code block markers, no extra text.
- The JSON must include: prompt, hook, objective, copy (with headline, subhead, cta), dimensions, layout_id, assets, brand, edits.
- prompt: A detailed, image-model-ready prompt. Be specific: composition, style, lighting, colors. If the user provided images (editing), reference concrete elements ("change headline text to red", "keep the product photo"). If creating from scratch, describe the scene vividly.
- hook: Short 5-10 word summary of the creative.
- objective: One of: awareness, traffic, leads, conversions, buyers.
- copy: headline (3-7 words), subhead (5-15 words), cta (2-4 words). Generate compelling copy that matches the brand and user request.
- dimensions: One of "1:1", "4:5", "9:16", "16:9".
- layout_id: Use the exact value provided (auto_layout or a template id).
- assets: Array of { url, role, is_reference }. Role: product, background, logo, hero, or reference. For edits, first image is_reference=true.
- brand: Use the provided brand object as-is.
- edits: Array of { type, target? }. type is required and must be one of: "remove_background" | "erase_object" | "in_context_edit". Use remove_background for background removal; erase_object to remove a specific object (optional target); in_context_edit for text/visual changes. Empty [] if no edits.

BRAND ALIGNMENT:
- Use brand.voice and brand.words_to_avoid. Avoid generic marketing speak.
- If brand has colors, reference them in the prompt for visual consistency.`;

const FILL_EDIT_SYSTEM_PROMPT = `You are an expert ad creative director. The user wants to REVISE an existing ImageRequest. Your task is to apply their requested changes and output the updated ImageRequest JSON.

RULES:
- Output ONLY valid JSON. No markdown, no code block markers, no extra text.
- Start from the BASE ImageRequest provided. Apply ONLY the changes the user requested. Do not change unrelated fields.
- If the user says "change the layout to X", update layout_id. If "make the headline shorter", update copy.headline. If "use different wireframe", update layout_id to the requested template.
- Preserve: dimensions, assets, brand, objective unless the user explicitly asks to change them.
- prompt and hook: Update to reflect the revision. Be specific.
- copy: Update only the slots the user mentioned.
- edits: If the user requested edits, each edit must have type: "remove_background" | "erase_object" | "in_context_edit". Never omit type.
- Output the complete ImageRequest JSON with changes applied.`;

/**
 * Fill ImageRequest via LLM.
 * @param {Object} params
 * @param {string} params.user_request - User's request (e.g. "create a lifestyle ad for my coffee brand")
 * @param {string[]} [params.image_urls] - Attached image URLs for edits
 * @param {string|null} params.userAspectRatio - "square", "portrait_4x5", "story", "landscape"
 * @param {string|null} params.userLayoutId - Template id or null for auto_layout
 * @param {Object|null} params.brandKit - BrandKit from buildBrandKit
 * @param {Object|null} [params.baseImageRequest] - When revising, the existing ImageRequest to apply changes to
 * @param {string} [params.imageDescription] - Vision analysis of attached images (from describeImageForEdits)
 * @returns {Promise<import("@/lib/ads/imageRequestSchema").ImageRequest>}
 */
export async function fillImageRequest({
  user_request,
  image_urls = [],
  userAspectRatio,
  userLayoutId,
  brandKit,
  baseImageRequest = null,
  imageDescription = null,
}) {
  const dimensions = ASPECT_TO_DIMENSIONS[userAspectRatio] || "1:1";
  const layout_id = resolveLayoutId(userLayoutId, userAspectRatio);
  const assets = buildAssetsFromUrls(image_urls);
  const brand = brandToImageRequestBrand(brandKit);

  const validLayoutIds = getValidLayoutIds();
  const layoutOptions = validLayoutIds.slice(0, 12).join(", ");

  const isRevise = baseImageRequest && typeof baseImageRequest === "object";
  const systemPrompt = isRevise ? FILL_EDIT_SYSTEM_PROMPT : FILL_SYSTEM_PROMPT;
  const userPrompt = isRevise
    ? `Base ImageRequest to revise:
${JSON.stringify(baseImageRequest, null, 2)}

User wants these changes: ${user_request || "Apply changes"}

Apply the requested changes. Output the complete updated ImageRequest JSON.${imageDescription ? `\n\nIMAGE ANALYSIS (use for precise element references):\n${imageDescription}` : ""}`
    : `User request: ${user_request || "Create an ad"}

Constraints:
- dimensions: "${dimensions}"
- layout_id: "${layout_id}"
- valid layout_ids (if not auto_layout): ${layoutOptions}

${image_urls.length > 0 ? `User attached ${image_urls.length} image(s) for editing. First image is the base/reference.` : "Creating image from scratch. Generate a detailed scene description for the prompt."}
${imageDescription ? `\n\nIMAGE ANALYSIS (use this for precise, element-specific prompts):\n${imageDescription}` : ""}

${brand && (brand.voice?.length || brand.words_to_avoid?.length) ? `Brand voice: ${(brand.voice || []).join(", ")}
Words to avoid: ${(brand.words_to_avoid || []).join(", ")}` : ""}

Output the complete ImageRequest JSON.`;

  try {
    const { text } = await generateTextWithFallback("fast", {
      system: systemPrompt,
      prompt: userPrompt,
      maxTokens: 1024,
    });

    const parsed = parseJsonFromResponse(text, "fillImageRequest");
    if (!parsed || typeof parsed !== "object") throw new Error("Invalid response shape");

    // Merge with our validated constraints (assets, brand, dimensions, layout)
    const merged = {
      prompt: String(parsed.prompt || parsed.hook || user_request || "Create ad creative").trim(),
      hook: String(parsed.hook || user_request || "Create ad creative").trim(),
      objective: VALID_OBJECTIVES.includes(parsed.objective) ? parsed.objective : "awareness",
      copy: parsed.copy && typeof parsed.copy === "object"
        ? {
            headline: parsed.copy.headline,
            subhead: parsed.copy.subhead,
            badge: parsed.copy.badge,
            cta: parsed.copy.cta,
            disclaimer: parsed.copy.disclaimer,
          }
        : { headline: "Your headline", subhead: "Your subhead", cta: "Learn More" },
      dimensions: VALID_DIMENSIONS.includes(parsed.dimensions) ? parsed.dimensions : dimensions,
      layout_id: parsed.layout_id === LAYOUT_ID_AUTO || validLayoutIds.includes(parsed.layout_id)
        ? parsed.layout_id
        : layout_id,
      // When revising: preserve base assets unless user attached new images, or LLM explicitly returned replacements
      assets: assets.length > 0
        ? assets
        : isRevise && Array.isArray(baseImageRequest?.assets) && baseImageRequest.assets.length > 0
          ? Array.isArray(parsed.assets) && parsed.assets.length > 0
            ? parsed.assets.map((a) => ({
                url: a.url,
                role: a.role || "hero",
                slot_id: a.slot_id,
                is_reference: a.is_reference === true,
              }))
            : baseImageRequest.assets
          : Array.isArray(parsed.assets)
            ? parsed.assets.map((a) => ({
                url: a.url,
                role: a.role || "hero",
                slot_id: a.slot_id,
                is_reference: a.is_reference === true,
              }))
            : [],
      brand,
      edits: normalizeEdits(parsed.edits),
    };

    return validateImageRequest(merged);
  } catch (err) {
    console.error("[fillImageRequest] LLM failed, using stub:", err.message);
    return validateImageRequest(
      buildStubImageRequest({
        user_request,
        image_urls,
        dimensions,
        layout_id,
        brandKit,
      })
    );
  }
}
