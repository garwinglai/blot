/**
 * describeImageForEdits
 * Uses a vision model to analyze attached images for ad edit context.
 * Returns a description of text, layout, visuals, and elements to preserve/change
 * so the AI can write precise, element-specific edit prompts.
 *
 * Phase 6: Vision for attached images in propose_image_request.
 */

import { generateTextWithFallback } from "@/lib/ai";

const SYSTEM_PROMPT = `You are analyzing one or more images that a user has attached for ad creative editing.

Describe each image in detail so an ad creative director can write precise edit instructions. Include:

1. **Text content** - All visible text (headlines, subheadlines, CTAs, disclaimers). Note position, font size (large/small/medium), and placement (top, center, bottom, overlapping product).

2. **Layout and composition** - Where elements are placed. Product position (left, right, center). Text overlay areas. Grid or asymmetric layout.

3. **Visual elements** - Logos, icons, product shots, backgrounds. What should be preserved vs. changed when the user asks for edits. Count repeated elements (e.g. "2 animals", "3 text blocks").

4. **Colors** - Dominant colors, accent colors, background tone.

5. **Elements to reference in edits** - Specific things to mention when writing prompts (e.g. "the headline in the top-left", "the product photo", "the blue CTA button").

Output a concise structured description (2-4 paragraphs per image). Be specific so edits like "change the headline to red" can target the right element.

If multiple images: describe each separately, numbered Image 1, Image 2, etc.`;

/**
 * Describe attached images for ad edit context.
 * @param {string[]} imageUrls - URLs of attached images
 * @returns {Promise<string>} Description useful for writing precise edit prompts
 */
export async function describeImageForEdits(imageUrls = []) {
  if (!imageUrls?.length) return "";

  const contentParts = [
    {
      type: "text",
      text: `Describe these ${imageUrls.length} image(s) for ad creative editing. Focus on text content, layout, visuals, and elements the user might want to change or preserve.`,
    },
  ];

  for (let i = 0; i < imageUrls.length; i++) {
    contentParts.push({ type: "text", text: `\n--- Image ${i + 1} ---` });
    contentParts.push({ type: "image", image: imageUrls[i] });
  }

  try {
    const { text } = await generateTextWithFallback("vision", {
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: contentParts }],
      temperature: 0.2,
      maxTokens: 1024,
    });

    return (text || "").trim();
  } catch (err) {
    console.error("[describeImageForEdits] Vision analysis failed:", err.message);
    return "";
  }
}
