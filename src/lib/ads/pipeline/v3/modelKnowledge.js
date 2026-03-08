/**
 * V3 Image Pipeline — Model Knowledge Base
 *
 * Structured reference that the LLM intent classifier reads to pick
 * the right fal.ai model for each step of a multi-step image request.
 *
 * Each capability maps to exactly ONE preferred model with its API schema,
 * best-practice tips, and brand-kit integration notes.
 */

// ── Capability definitions ────────────────────────────────────────────

export const CAPABILITIES = [
  {
    id: "remove_background",
    label: "Remove background",
    model: "fal-ai/bria/background/remove",
    inputSchema: {
      image_url: { required: true, type: "string", desc: "URL of image to remove background from" },
    },
    outputKey: "image", // result.data.image.url
    when: "User wants to isolate/cut out a subject from its background.",
    tips: "Returns a PNG with transparency. Fast (~2s). No prompt needed.",
    brandIntegration: null,
    cost: "$0.018",
    avgSeconds: 2,
  },
  {
    id: "erase_object",
    label: "Erase object / element from image",
    model: "fal-ai/flux-pro/kontext",
    inputSchema: {
      prompt:         { required: true,  type: "string",  desc: "Natural language instruction describing what to remove" },
      image_url:      { required: true,  type: "string",  desc: "Image to edit" },
      guidance_scale: { required: false, type: "number",  default: 3.5 },
      output_format:  { required: false, type: "string",  default: "jpeg" },
      num_images:     { required: false, type: "number",  default: 1 },
    },
    outputKey: "images",
    when: "User wants to remove labels, text, watermarks, or unwanted objects from an image. No mask needed — uses text instruction.",
    tips: [
      "Describe what to remove: 'remove the lamp on the right', 'erase the watermark'.",
      "Kontext preserves unmentioned parts of the image.",
      "No mask required — purely text-driven object removal.",
    ],
    brandIntegration: null,
    cost: "$0.04",
    avgSeconds: 6,
  },
  {
    id: "add_text_typography",
    label: "Generate image with text / typography",
    model: "fal-ai/ideogram/v3",
    inputSchema: {
      prompt:          { required: true,  type: "string",  desc: "Full description including quoted text to render" },
      image_size:      { required: false, type: "string",  desc: "e.g. 'square_hd', 'landscape_4_3'", default: "square_hd" },
      style:           { required: false, type: "enum",    values: ["AUTO", "GENERAL", "REALISTIC", "DESIGN"], default: "AUTO" },
      rendering_speed: { required: false, type: "enum",    values: ["TURBO", "BALANCED", "QUALITY"], default: "QUALITY" },
      color_palette:   { required: false, type: "object",  desc: "{ members: [{ rgb: {r,g,b}, color_weight }] } for brand colors" },
      negative_prompt: { required: false, type: "string",  default: "" },
      expand_prompt:   { required: false, type: "boolean", default: true },
    },
    outputKey: "images", // result.data.images[0].url
    when: "User wants readable text rendered ON an image — headlines, CTAs, prices, slogans. Also good for full ad designs from scratch (SaaS/generic) where text accuracy matters.",
    tips: [
      "Wrap all desired text in double-quotes inside the prompt, e.g. '...with text \"20% OFF\" at the top'.",
      "Use rendering_speed: 'QUALITY' for best text accuracy.",
      "Use style: 'DESIGN' for ad-layout aesthetics.",
      "Pass brand colors via color_palette.members for consistent output.",
      "expand_prompt: true lets Ideogram enhance the prompt for better results.",
    ],
    brandIntegration: "colors → color_palette.members; visual_style_tags → style hint; brand_voice → prompt wording",
    cost: "$0.03–$0.09",
    avgSeconds: 7,
  },
  {
    id: "scene_placement",
    label: "Place product in a scene",
    model: "fal-ai/bria/product-shot",
    inputSchema: {
      image_url:         { required: true,  type: "string", desc: "Product image URL (ideally bg-removed)" },
      scene_description: { required: false, type: "string", desc: "Text description of the scene to place the product in" },
      ref_image_url:     { required: false, type: "string", desc: "Reference image for the scene/background" },
    },
    outputKey: "image",
    when: "User has a single product image and wants it placed in a described environment (e.g. 'place my mug on a coffee shop table'). Optimized for e-commerce product shots.",
    tips: [
      "Best results when the product image has a transparent/removed background first.",
      "Preserves product integrity — specifically trained for commercial product photography.",
      "Can use either a text scene_description OR a ref_image_url for the background, or both.",
      "Be specific about surface, lighting, and angle in the scene description.",
    ],
    brandIntegration: "photography_style → scene_description lighting/mood; visual_profile → scene aesthetic",
    cost: "$0.04",
    avgSeconds: 8,
  },
  {
    id: "composite_images",
    label: "Merge / composite multiple images",
    model: "fal-ai/qwen-image-edit-2509",
    inputSchema: {
      prompt:     { required: true, type: "string",   desc: "Describe how the images should be merged" },
      image_urls: { required: true, type: "string[]", desc: "Array of image URLs to composite" },
    },
    outputKey: "images",
    when: "User has 2+ images (e.g. product + background) and wants them merged/composited together.",
    tips: [
      "Handles perspective and lighting correction automatically.",
      "Describe the spatial relationship clearly: 'place the coffee cup on the table in the center of the background image'.",
      "Multi-image input — first image is typically the subject, second is the background.",
    ],
    brandIntegration: "visual_profile → prompt aesthetic; photography_style → lighting description",
    cost: "$0.04",
    avgSeconds: 7,
  },
  {
    id: "logo_vector_art",
    label: "Generate logo / vector art",
    model: "fal-ai/recraft-v3",
    inputSchema: {
      prompt:      { required: true,  type: "string",  desc: "Description of the logo or vector art" },
      style:       { required: false, type: "string",  desc: "'vector_illustration' for logos/icons, 'digital_illustration' for other art", default: "vector_illustration" },
      image_size:  { required: false, type: "object",  desc: "{ width, height } in pixels", default: { width: 1024, height: 1024 } },
      output_format: { required: false, type: "string", default: "png" },
    },
    outputKey: "images",
    when: "User wants a logo, icon, brand mark, or vector illustration generated from scratch.",
    tips: [
      "Use style: 'vector_illustration' for clean, scalable logos.",
      "Excellent at rendering text in logos — include desired text in prompt.",
      "SOTA on Hugging Face text-to-image benchmark.",
      "Cost is $0.08 for vector style.",
    ],
    brandIntegration: "colors → prompt color references; business_name → include in text; visual_style_tags → style direction",
    cost: "$0.04–$0.08",
    avgSeconds: 5,
  },
  {
    id: "in_context_edit",
    label: "Edit image via natural language",
    model: "fal-ai/flux-pro/kontext",
    inputSchema: {
      prompt:         { required: true,  type: "string",  desc: "Natural language edit instruction" },
      image_url:      { required: true,  type: "string",  desc: "Image to edit" },
      guidance_scale: { required: false, type: "number",  default: 3.5 },
      output_format:  { required: false, type: "string",  default: "jpeg" },
      num_images:     { required: false, type: "number",  default: 1 },
    },
    outputKey: "images",
    when: "User wants to edit an existing image with a text instruction — move elements, change colors, place a logo at a specific position, swap styles.",
    tips: [
      "Works via natural language: 'place the logo at the top-right corner', 'change the car to red'.",
      "Preserves unmentioned parts of the image.",
      "guidance_scale 3.5 is the sweet spot for most edits.",
      "12B parameter model — understands spatial instructions well.",
    ],
    brandIntegration: "logo_url → use as reference for logo placement; colors → mention in edit instruction",
    cost: "$0.04",
    avgSeconds: 6,
  },
  {
    id: "full_ad_design",
    label: "Design a complete ad from scratch",
    model: "fal-ai/ideogram/v3",
    inputSchema: {
      prompt:          { required: true,  type: "string",  desc: "Complete ad description with text in quotes" },
      image_size:      { required: false, type: "string",  default: "square_hd" },
      style:           { required: false, type: "enum",    values: ["AUTO", "GENERAL", "REALISTIC", "DESIGN"], default: "DESIGN" },
      rendering_speed: { required: false, type: "enum",    values: ["TURBO", "BALANCED", "QUALITY"], default: "QUALITY" },
      color_palette:   { required: false, type: "object",  desc: "Brand colors" },
      negative_prompt: { required: false, type: "string",  default: "" },
      expand_prompt:   { required: false, type: "boolean", default: true },
    },
    outputKey: "images",
    when: "User wants a full ad designed from scratch with no product images (typical for SaaS, services). Includes background imagery + text + layout.",
    tips: [
      "Include ALL desired text in double-quotes within the prompt.",
      "Use style: 'DESIGN' for clean ad-layout aesthetics.",
      "Describe layout structure: 'text at top-right, person in background, CTA button at bottom'.",
      "Best model for text-heavy designs where accurate typography matters.",
    ],
    brandIntegration: "colors → color_palette; brand_voice/tone_descriptors → prompt wording; tagline/value_props → ad copy; ad_guidance → layout hints",
    cost: "$0.03–$0.09",
    avgSeconds: 7,
  },
];

// ── Quick lookup by ID ────────────────────────────────────────────────

export const CAPABILITY_MAP = Object.fromEntries(
  CAPABILITIES.map((c) => [c.id, c])
);

// Fallback: when classifier returns model path instead of capability ID
export const MODEL_TO_CAPABILITY = Object.fromEntries(
  CAPABILITIES.map((c) => [c.model, c.id])
);

// ── Aspect-ratio map for fal models ───────────────────────────────────

export const ASPECT_RATIO_MAP = {
  square:       { falSize: "square_hd",      width: 1024, height: 1024, ratio: "1:1" },
  portrait_4x5: { falSize: "portrait_4_3",   width: 1024, height: 1280, ratio: "4:5" },
  story:        { falSize: "portrait_16_9",  width: 1080, height: 1920, ratio: "9:16" },
  landscape:    { falSize: "landscape_16_9", width: 1920, height: 1080, ratio: "16:9" },
};

// ── Condensed text version for LLM system prompt injection ─────────────

export function getModelKnowledgePrompt() {
  const lines = CAPABILITIES.map((c) => {
    const inputs = Object.entries(c.inputSchema)
      .map(([k, v]) => `${k}${v.required ? "*" : ""}`)
      .join(", ");
    const tips = Array.isArray(c.tips) ? c.tips.join(" ") : (c.tips || "");
    return `- ${c.id} → ${c.model} (${c.cost}, ~${c.avgSeconds}s)\n  When: ${c.when}\n  Inputs: ${inputs}\n  Tips: ${tips}`;
  });

  return `## Available Image Capabilities\n\n${lines.join("\n\n")}`;
}
