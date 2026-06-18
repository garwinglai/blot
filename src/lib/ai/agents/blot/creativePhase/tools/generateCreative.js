/**
 * generate_creative — the curate gear of the image-first creative phase.
 *
 * Produces ONE complete ad creative — image AND copy together — for a single
 * angle, and emits it into chat as a generated-image card tagged with
 * `creative_context`. The card renders "Use this creative"; one click saves the
 * image to assets and binds the image + this copy into a cohort box (Option A:
 * fill = commit). Nothing lands in the creative tab until the user clicks —
 * generation is the proposal, the click is the yes.
 *
 * The fused image+copy generation lives in generateOneCreative (shared with the
 * generate-all gear). This tool wraps it: resolve the plan, generate, tag the
 * envelope, emit. The angle the LLM passes carries the strategy steering it
 * confirmed with the user. ad_index is optional — when omitted, the bind
 * endpoint auto-picks the next open box for the angle.
 */

import { tool } from "ai";
import { z } from "zod";
import { emitGeneratedImage } from "../../imageTools/emitGeneratedImage";
import { verifyPlan, resolvePlanId, loadDraft } from "./sharedHelpers";
import { generateOneCreative } from "../generation/generateOneCreative";
import { buildCreativeContext } from "../generation/buildCreativeContext";
import { resolveTargetAdIndex } from "../generation/resolveTargetAdIndex";

export function createGenerateCreativeTool(ctx) {
  const { supabase, userId } = ctx;
  return tool({
    description:
      "Generate ONE complete ad creative — image and copy together — for a " +
      "single angle, during the creative phase. The result appears in chat with " +
      "a 'Use this creative' button; the user clicks it to commit the ad into the " +
      "creative tab. Use this for the curate gear: build one ad, let the user " +
      "react, then build the next. Pass the angle you're testing (with its " +
      "strategy fields) and the image(s) the USER shared/attached this conversation " +
      "to build around. Never reach into the asset library on your own — if the user " +
      "hasn't shared an image, ask them for one (a product photo or an ad they like) " +
      "before calling this. Omit ad_index to fill the next open slot for the angle. " +
      "SET use_image_as_is=true when the user's image is ALREADY a finished, ad-ready " +
      "creative they want to run as-is — this skips image generation (saves credits) " +
      "and uses their image directly, only writing the surrounding copy. Always confirm " +
      "with the user FIRST (generate a fresh ad vs. use their image as-is) before " +
      "setting this — never assume.",
    inputSchema: z.object({
      angle: z
        .object({
          label: z.string().min(1).describe("Plain benefit/positioning label for this angle."),
          framework: z.string().optional(),
          awareness_level: z.string().optional(),
          angle_strategy: z.string().optional(),
          headline_strategy: z.string().optional(),
          body_framework: z.string().optional(),
          buyer_reason: z.string().optional(),
        })
        .describe("The angle being tested — carries the strategy steering confirmed with the user."),
      product_image_urls: z
        .array(z.string().url())
        .min(1)
        .describe("URLs of the image(s) the USER shared/attached to build around (uploads or @-mentioned products). Required — never auto-pull from the library."),
      ad_index: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Target box. Omit to auto-pick the next open slot for this angle on bind."),
      scene_prompt: z
        .string()
        .optional()
        .describe("OPTIONAL scene hint, only when the user asked for something specific (e.g. 'on a kitchen counter', 'outdoors at sunset'). Omit it normally — the system already art-directs a distinct scene per angle from the angle's strategy, so you don't hand-write scenes. Pass this only to honor an explicit user request."),
      product_ids: z
        .array(z.string())
        .optional()
        .describe("Catalog product UUIDs aligned with product_image_urls, for grounding."),
      headline_in_image: z
        .string()
        .optional()
        .describe("Optional SHORT promo text to render in the image — ONLY for a real offer/deal like '40% OFF' or 'Buy 1 Get 1'. Do NOT stamp the angle or benefit as a caption (e.g. 'Save money', 'No more leaks') — the image must SHOW the benefit visually and the words live in the ad copy. Leave this empty unless there's a genuine promo. Ignored when use_image_as_is is true."),
      use_image_as_is: z
        .boolean()
        .optional()
        .describe("TRUE when the user's provided image is already a finished, ad-ready creative they want to run unchanged. Skips Fal image generation (saves credits) and uses product_image_urls[0] directly; only the copy is written. Confirm with the user before setting this."),
      clean_background: z
        .boolean()
        .optional()
        .describe("TRUE when the seed product photo has a BUSY background (the vision read tags it background='busy') that would bleed into the generated ad. Cuts the product out before building the scene so generation starts from a clean subject. Leave off for clean/cutout seeds and for use_image_as_is. Mention to the user in one line that you cleaned the background first."),
    }),
    execute: async ({ angle, product_image_urls, ad_index, scene_prompt, product_ids, headline_in_image, use_image_as_is, clean_background }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const plan = auth.plan;
        const product = plan?.plan_data?.product || null;

        // Only the images the user actually shared this conversation — never the
        // asset library. If the LLM has none to pass, it should have asked first.
        const seedUrls = Array.isArray(product_image_urls) ? product_image_urls.filter(Boolean) : [];
        if (seedUrls.length === 0) {
          return JSON.stringify({
            error: "No user-shared image to build a creative from.",
            suggestion: "Ask the user to share a product photo or an ad they like (or @-mention a product), then build the creative. Do not pull from the asset library on your own.",
          });
        }

        const { imageResult, generatedCopy, scene, error } = await generateOneCreative({
          ctx,
          supabase,
          userId,
          plan,
          product,
          angle,
          adIndex: ad_index,
          productImageUrls: seedUrls,
          productIds: product_ids,
          scenePrompt: scene_prompt,
          headlineInImage: headline_in_image,
          useImageAsIs: use_image_as_is === true,
          cleanBackground: clean_background === true,
        });

        if (error === "no_product_image") {
          return JSON.stringify({
            error: "No user-shared image to build a creative from.",
            suggestion: "Ask the user to share a product photo or an ad they like, then build the creative.",
          });
        }
        if (!imageResult?.ok) {
          return JSON.stringify({ error: imageResult?.error, suggestion: imageResult?.suggestion });
        }

        // Resolve the concrete box this creative targets (explicit ad_index, else
        // the next open box for the angle) so the card's "Use creative for Ad N"
        // label is definite instead of deferring the choice to click time.
        const { creatives } = await loadDraft(supabase, userId, planId);
        const targetAdIndex = resolveTargetAdIndex(creatives, {
          adIndex: Number.isInteger(ad_index) ? ad_index : null,
          angle,
        });

        const creativeContext = buildCreativeContext({
          planId,
          adIndex: targetAdIndex,
          angle,
          generated: generatedCopy,
        });

        const entry = await emitGeneratedImage({
          ctx,
          sourceUrl: imageResult.url,
          derivationType: use_image_as_is === true ? "provided" : "generated",
          prompt: scene,
          creativeContext,
        });

        console.log("[creativePhase:tool] generate_creative produced a creative", {
          plan_id: planId,
          ad_index: creativeContext.ad_index,
          angle: angle.label,
          has_headline: creativeContext.copy.headlines.length > 0,
        });

        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        console.error("[creativePhase:tool] generate_creative failed", {
          plan_id: planId, err: err?.message,
        });
        return JSON.stringify({
          error: "Couldn't build that creative.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
