/**
 * generate_ad tool — create an advertising image that places one or more
 * products into a generated scene (e.g. "make a Christmas ad for this pet bed",
 * "put both of these together in a cozy cabin").
 *
 * Image-to-image: the product image(s) are the locked references (nano-banana
 * keeps each product unchanged and builds the scene around them). When the LLM
 * has catalog product_ids, we ground the instruction on the products' real
 * titles + descriptions (NOT baked-in examples — see buildAdInstruction).
 *
 * Use this for ads built AROUND a product in a DESCRIBED scene. For placing a
 * product into a scene the user PROVIDED as a background image, use
 * compose_images. For modifying an existing image, use edit_image.
 */

import { tool } from "ai";
import { z } from "zod";
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { generateAdImage } from "./generateAdImage";
import { clearImageProgress } from "./imageProgress";

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Create an advertising image that places one or more products into a " +
      "generated scene. Use when the user wants an ad or marketing image built " +
      "around a product (or several products together), e.g. 'make a Christmas " +
      "ad for this' or 'put both of these in a cozy cabin'. Pass the product " +
      "image URLs (attached images, or @-mentioned products' images) and the " +
      "user's scene request. Pass product_ids (aligned with the image URLs) " +
      "when products were @-mentioned so the scene fits the real products. " +
      "Give it the ANGLE the ad argues and the words that go ON the image — the same two things " +
      "the campaign build decides for every ad. Without them this produces a nice photograph of " +
      "the product rather than an ad. For placing a " +
      "product into a background image the user provided, use compose_images. " +
      "For editing an existing image, use edit_image. This is the right tool for a " +
      "refresh creative too — generate here, then once the owner okays it, call " +
      "propose_creative with this image's id to add it to the live ad set.",
    inputSchema: z.object({
      product_image_urls: z.array(z.string().url()).optional().describe(
        "URLs of the product images to build the ad around — ONLY for images the owner " +
        "attached or shared this conversation. For a product in their catalog, pass " +
        "product_ids instead and leave this off; the real catalog photo is resolved " +
        "server-side. NEVER pass a brand logo, a competitor ad, or an existing ad's " +
        "creative here: whatever is in this list is treated as the product itself and " +
        "gets rendered as the product.",
      ),
      angle: z
        .object({
          label: z.string().max(80).describe("What this ad argues, in a few words."),
          hook: z.string().max(160).optional().describe("The one line the ad leads with."),
          buyer_reason: z.string().max(200).optional().describe(
            "The real reason THIS buyer acts. Grounded in the product, its reviews, or the brand — never invented.",
          ),
          awareness: z.enum(AWARENESS_STAGES).optional().describe(
            "What the reader already knows. Decides what the picture has to do before it can sell: "
            + "someone who doesn't know the problem exists cannot be closed by a price.",
          ),
        })
        .describe(
          "The argument this ad makes. Work it out from the product and what the user asked for. "
          + "This is what the picture has to dramatize, and it is the difference between an ad and "
          + "a product photo.",
        ),
      scene: z.string().optional().describe(
        "ONLY the user's OWN art direction, in their words, when they actually specified something "
        + "('on a marble counter at sunset', 'outdoors in the snow'). It is treated as a LOCK — "
        + "everything named in it must appear exactly as described. Leave it EMPTY when they just "
        + "asked for an ad: your own idea of a nice scene put here becomes an unbreakable spec and "
        + "stops the art director designing anything.",
      ),
      product_ids: z.array(z.string()).optional().describe(
        "Catalog product UUIDs (from the [ACTIVE PRODUCT] / [MENTIONS] block or the " +
        "campaign context's product line). Pass these ALONE for a catalog product — " +
        "the product's real photo and details are pulled server-side. Align by position " +
        "with product_image_urls only when you're also passing attached images.",
      ),
      overlay_text: z.string().max(48).optional().describe(
        "The short line of text to render ON the image (e.g. '50% OFF', 'Never scrub again', "
        + "'$200 a year'). Write one for essentially EVERY ad: a feed gives under a second and the "
        + "caption gets truncated, so a wordless image says nothing. What varies between ads is the "
        + "KIND of line, not whether it exists. Omit only when you have a real reason this ad is "
        + "stronger silent.",
      ),
      callouts: z.array(z.string().min(2).max(24)).max(2).optional().describe(
        "Up to 2 very short benefit labels to sit beside the product ('MACHINE WASHABLE'). Each "
        + "must be a concrete, verifiable attribute you can point at from the product or a real "
        + "review — never a claim you cannot source, never a repeat of overlay_text.",
      ),
      cta: z.string().max(22).optional().describe(
        "Optional button label ('SHOP NOW', 'GET 25% OFF') — 2-4 words, imperative. Only when the "
        + "ad carries on-image text at all, and only for a promise the landing page actually keeps.",
      ),
      offer: z.string().max(120).optional().describe(
        "A real, live offer or discount, when there is one. Never invent one.",
      ),
      avoid: z.array(z.string().max(160)).max(4).optional().describe(
        "One short line per creative this ad must NOT resemble — the ones already running or "
        + "already tested, described as SHOTS ('product on white, headline in a top bar', "
        + "'before/after split in a kitchen'). Fill this on a refresh: you can see the live ads "
        + "with view_running_creative and the full history in the creative ledger, and without it "
        + "the art director designs blind and can hand back a variation of the ad you are "
        + "replacing. Describe the picture, not the angle.",
      ),
    }),
    execute: async ({ product_image_urls, product_ids, angle, scene, overlay_text, callouts, cta, offer, avoid }) => {
      try {
        // Both inputs are optional so a catalog product can be named by id alone —
        // but one of them has to say WHAT the ad is of.
        if (!product_image_urls?.length && !product_ids?.length) {
          return JSON.stringify({
            error: "I need to know what the ad is of.",
            suggestion: "Pass the catalog product's id, or an image the owner attached.",
          });
        }
        const gen = await generateAdImage(context, {
          productImageUrls: product_image_urls,
          productIds: product_ids,
          angle,
          scene,
          overlayText: overlay_text,
          callouts,
          cta,
          offer,
          avoid,
        });
        if (!gen.ok) return JSON.stringify({ error: gen.error, suggestion: gen.suggestion });
        return JSON.stringify({ generated_images: [gen.entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't generate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
