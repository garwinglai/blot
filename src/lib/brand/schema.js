/**
 * Brand Kit Schema
 * Zod schema defining the canonical BrandKit shape used by tools + pipeline.
 *
 * Sources:
 *   business_profiles → business context
 *   branding          → visual identity, voice, strategy
 *   assets            → logos, product images, etc.
 */

import { z } from "zod";

// ── Color schema ─────────────────────────────────────────────────────

const colorSchema = z.object({
  hex: z.string(),
  label: z.string().optional(),
  role: z.string().optional(), // e.g., "primary", "secondary", "accent"
}).passthrough();

// ── Typography schema ────────────────────────────────────────────────

const typographyStyleSchema = z.object({
  family: z.string(),
  role: z.string().optional(), // e.g., "heading", "body", "accent"
  weight: z.union([z.string(), z.number()]).optional(),
  style: z.string().optional(), // e.g., "normal", "italic"
}).passthrough();

// ── Asset schema ─────────────────────────────────────────────────────

const assetSchema = z.object({
  id: z.string(),
  file_name: z.string(),
  file_type: z.string().optional(),
  mime_type: z.string().optional(),
  storage_path: z.string().optional(),
  source_url: z.string().nullable().optional(),
  is_logo: z.boolean().optional(),
  asset_category: z.string().nullable().optional(), // "logo" | "product" | "screenshot" | "hero" | "lifestyle" | "general"
  description: z.string().nullable().optional(),
  price_cents: z.number().int().nullable().optional(), // Product price in cents (e.g., 1999 = $19.99)
}).passthrough(); // passthrough allows extra columns (original_width, etc.) if they exist

// ── Visual profile schema ────────────────────────────────────────────

const visualProfileSchema = z.object({
  aesthetic: z.string().optional(),
  mood: z.string().optional(),
  lighting: z.string().optional(),
  color_temperature: z.string().optional(),
  composition_style: z.string().optional(),
  texture_preference: z.string().optional(),
}).passthrough();

// ── Ad guidance schema ───────────────────────────────────────────────

const adGuidanceSchema = z.object({
  recommended_formats: z.array(z.string()).optional(),
  headline_style: z.string().optional(),
  cta_style: z.string().optional(),
  avoid: z.array(z.string()).optional(),
  competitive_angle: z.string().optional(),
}).passthrough();

// ── Main BrandKit schema ─────────────────────────────────────────────

export const brandKitSchema = z.object({
  // Identity — from business_profiles + branding
  id: z.string(),                               // branding.id
  business_id: z.string(),                       // business_profiles.id
  business_name: z.string().nullable().optional(),
  industry: z.string().nullable().optional(),
  business_description: z.string().nullable().optional(),
  target_audience: z.string().nullable().optional(),
  website_url: z.string().nullable().optional(),  // business_profiles.source_url
  tagline: z.string().nullable().optional(),

  // Visual identity — from branding
  colors: z.array(colorSchema).default([]),       // branding.brand_colors (normalized)
  typography: z.array(typographyStyleSchema).default([]), // branding.typography_styles
  visual_style_tags: z.array(z.string()).default([]),
  visual_profile: visualProfileSchema.nullable().optional(),
  photography_style: z.string().nullable().optional(),
  homepage_screenshot_url: z.string().nullable().optional(),

  // Voice & messaging — from branding
  brand_voice: z.array(z.string()).default([]),
  tone_descriptors: z.array(z.string()).default([]),
  value_props: z.array(z.string()).default([]),
  words_to_avoid: z.array(z.string()).default([]),

  // Strategy — from branding
  ad_guidance: adGuidanceSchema.nullable().optional(),

  // Extended brand context — feedstock for creative-phase prompts.
  // Voice anchors (brand_voice_examples) win over declared rules (brand_voice)
  // because concrete examples are sharper signal than abstract descriptors.
  pain_points: z.any().nullable().optional(),
  use_cases: z.any().nullable().optional(),
  brand_voice_examples: z.array(z.string()).default([]),
  restricted_topics: z.any().nullable().optional(),
  brand_story: z.string().nullable().optional(),
  positioning_notes: z.string().nullable().optional(),
  key_materials: z.any().nullable().optional(),
  scraped_pages: z.any().nullable().optional(),

  // Pricing
  aov_cents: z.number().int().nullable().optional(),
  aov_source: z.string().nullable().optional(),
  aov_sample_size: z.number().int().nullable().optional(),
  aov_window_days: z.number().int().nullable().optional(),
  aov_last_synced_at: z.string().nullable().optional(),
  profit_margin_percent: z.number().nullable().optional(),
  margin_source: z.string().nullable().optional(),

  // Industry benchmarks
  industry_benchmarks: z.any().nullable().optional(),
  benchmarks_fetched_at: z.string().nullable().optional(),

  // NOTE: branding.calibrated_metrics column exists in the DB schema (Phase 0
  // migration) but isn't read here. Calibration is computed fresh per plan
  // generation from user-selected past campaigns — no caching, no cross-product
  // carry-over.

  // @deprecated since 5.0 — populated by post-test review, read for v4
  // backward compat only. v5 plan generation reads computed L2 from
  // product_learnings aggregate via resolveBenchmarks. Column removal
  // scheduled for v5.1. See BLOT-V5-ARCHITECTURE.md §19.
  // Shape: { winning_angles: [], losing_angles: [], winning_audiences: [], notes: [] }
  learning_signals: z.any().nullable().optional(),

  // Assets — from assets table
  assets: z.array(assetSchema).default([]),
  logo_url: z.string().nullable().optional(),
  has_product_images: z.boolean().default(false),
});

/**
 * @typedef {z.infer<typeof brandKitSchema>} BrandKit
 */
