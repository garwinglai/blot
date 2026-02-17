/**
 * Image Request Schema
 *
 * Canonical JSON structure for submitting user requests to image models.
 * Ensures consistency and quality across different ad creative generation flows.
 *
 * Usage:
 *   import { imageRequestSchema, validateImageRequest } from "@/lib/ads/imageRequestSchema";
 *   const parsed = imageRequestSchema.parse(input);
 *
 * To derive from BrandKit:
 *   import { brandToImageRequestBrand } from "@/lib/ads/imageRequestSchema";
 *   const brand = brandToImageRequestBrand(brandKit);
 */

import { z } from "zod";

// ── Valid dimensions (aligned with adWireframes + ASPECT_RATIO_MAP) ──
const DIMENSION_OPTIONS = ["1:1", "4:5", "9:16", "16:9"];
const dimensionSchema = z.enum(DIMENSION_OPTIONS);

// ── Valid objectives ──
const OBJECTIVE_OPTIONS = ["leads", "buyers", "awareness", "traffic", "conversions"];
const objectiveSchema = z.enum(OBJECTIVE_OPTIONS);

// ── layout_id: "auto_layout" or valid template id ──
const LAYOUT_ID_AUTO = "auto_layout";

// ── Brand section (subset used for image generation) ──
const brandColorSchema = z.object({
  hex: z.string(),
  label: z.string().optional(),
  role: z.string().optional(), // "primary" | "secondary" | "accent"
});

const brandTypographySchema = z.object({
  family: z.string(),
  role: z.string().optional(), // "heading" | "body" | "accent"
  weight: z.union([z.string(), z.number()]).optional(),
  style: z.string().optional(), // "normal" | "italic"
});

export const imageRequestBrandSchema = z.object({
  colors: z.array(brandColorSchema).default([]),
  typography: z.array(brandTypographySchema).default([]),
  words_to_avoid: z.array(z.string()).default([]),
  voice: z.array(z.string()).default([]),
});

// ── Copy structure (optional fields for ad slots) ──
const copySchema = z
  .object({
    headline: z.string().optional(),
    subhead: z.string().optional(),
    badge: z.string().optional(),
    cta: z.string().optional(),
    disclaimer: z.string().optional(),
  })
  .optional();

// ── Asset reference (multi-image: role + is_reference for edits) ──
const assetSchema = z.object({
  url: z.string(),
  role: z.enum(["product", "background", "logo", "hero", "reference"]).optional(),
  slot_id: z.string().optional().describe("Wireframe slot id, e.g. image, logo"),
  is_reference: z.boolean().optional().describe("Base image for edits when editing; exactly one per request"),
});

// ── Edit operations (maps to pipeline capabilities) ──
const editSchema = z.object({
  type: z.enum(["remove_background", "erase_object", "in_context_edit"]),
  target: z.string().optional(), // e.g. "table" for erase_object
});

// ── Main schema ──
export const imageRequestSchema = z.object({
  prompt: z.string().describe("The prompt the user sends to the image models"),
  hook: z.string(),
  objective: objectiveSchema,
  copy: copySchema,
  dimensions: dimensionSchema,
  layout_id: z.union([z.literal(LAYOUT_ID_AUTO), z.string()]).describe("auto_layout or template id from adWireframes"),
  assets: z.array(assetSchema).default([]),
  brand: imageRequestBrandSchema.optional(),
  edits: z.array(editSchema).default([]),
});

// ── Type exports ──
/** @typedef {z.infer<typeof imageRequestSchema>} ImageRequest */
/** @typedef {z.infer<typeof imageRequestBrandSchema>} ImageRequestBrand */

// ── Brand derivation from BrandKit ──

/**
 * Map BrandKit (from buildBrandKit) to the brand shape used in image requests.
 * Use when assembling an image request from existing brand data.
 *
 * @param {Object|null} brandKit - BrandKit from buildBrandKit or useBrandKit
 * @returns {ImageRequestBrand}
 */
export function brandToImageRequestBrand(brandKit) {
  if (!brandKit) {
    return { colors: [], typography: [], words_to_avoid: [], voice: [] };
  }

  return {
    colors: (brandKit.colors || []).map((c) => ({
      hex: c.hex || "",
      label: c.label,
      role: c.role,
    })),
    typography: (brandKit.typography || brandKit.typography_styles || []).map((t) => ({
      family: t.family || t.font_family || "",
      role: t.role,
      weight: t.weight,
      style: t.style,
    })),
    words_to_avoid: brandKit.words_to_avoid || [],
    voice: brandKit.brand_voice || [],
  };
}

/**
 * Validate and parse an image request. Throws ZodError on failure.
 *
 * @param {unknown} input - Raw input to validate
 * @returns {ImageRequest}
 */
export function validateImageRequest(input) {
  return imageRequestSchema.parse(input);
}

/**
 * Safely parse an image request. Returns { success, data, error }.
 *
 * @param {unknown} input
 * @returns {{ success: true; data: ImageRequest } | { success: false; error: z.ZodError }}
 */
export function safeParseImageRequest(input) {
  const result = imageRequestSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}
