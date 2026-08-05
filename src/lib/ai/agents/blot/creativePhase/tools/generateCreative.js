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
      "strategy fields). You do NOT pass image URLs — the system already has every " +
      "image the user shared this conversation (uploads, @-mentioned products, " +
      "#-mentioned assets) and builds around them automatically. If the user " +
      "hasn't shared any image yet, ask them for one (a product photo or an ad " +
      "they like) before calling this. Omit ad_index to fill the next open slot " +
      "for the angle. SET use_image_as_is=true when the user's image is ALREADY a " +
      "finished, ad-ready creative they want to run as-is — this skips image " +
      "generation (saves credits) and uses their image directly, only writing the " +
      "surrounding copy. Always confirm with the user FIRST (generate a fresh ad " +
      "vs. use their image as-is) before setting this — never assume.",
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
      ad_index: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Target box. Omit to auto-pick the next open slot for this angle on bind."),
      scene_prompt: z
        .string()
        .optional()
        .describe("OPTIONAL scene hint, only when the user asked for something specific (e.g. 'on a kitchen counter', 'outdoors at sunset'). Omit it normally — with no hint the ad is briefed from its angle and the image model designs the shot, which is what you want. Pass this ONLY to honor an explicit user request, and in their words."),
      headline_in_image: z
        .string()
        .optional()
        .describe("Optional SHORT promo text to render in the image — ONLY for a real offer/deal like '40% OFF' or 'Buy 1 Get 1'. Do NOT stamp the angle or benefit as a caption (e.g. 'Save money', 'No more leaks') — the image must SHOW the benefit visually and the words live in the ad copy. Leave this empty unless there's a genuine promo. Ignored when use_image_as_is is true."),
      use_image_as_is: z
        .boolean()
        .optional()
        .describe("TRUE ONLY when the user's image is already a FINISHED, ad-ready creative (the vision read tags it AD-READY — a designed ad with its own composition) that they want to run unchanged. Skips Fal image generation and uses the user's shared image directly; only the copy is written. A plain product photo is NOT ad-ready — it's a seed you generate an ad from, even if its background is clean. Never set this on a product photo you asked the user for. Confirm with the user before setting this."),
      copy_reference_ad: z
        .boolean()
        .optional()
        .describe("TRUE when the user shared an ad (usually a COMPETITOR or designed ad) and wants it recreated for THEIR product — 'make it look like this', 'copy this style', 'replicate this exactly'. The user's OWN product comes from the catalog automatically — you don't pass it. This is the OPPOSITE of use_image_as_is: as-is RUNS the user's finished ad unchanged; copy_reference_ad REBUILDS around the user's product. Only set ONE of the two. When you set this, ALSO set replicate_exactly — ask the user which they want first."),
      replicate_exactly: z
        .boolean()
        .optional()
        .describe("Only meaningful with copy_reference_ad. TRUE = keep the reference's exact layout, crop, lighting, palette, and text placement, swapping in only their product and their words ('replicate it exactly', 'same layout, my product'). FALSE/omitted = recreate the look but restage the scene ('something like this', 'in that style'). ASK THE USER which they want before generating — one short line, e.g. \"Exact layout with your product and copy swapped in, or something in that style?\" — unless their wording already settles it. Neither reproduces the reference's logo or brand name."),
    }),
    execute: async ({ angle, ad_index, scene_prompt, headline_in_image, use_image_as_is, copy_reference_ad, replicate_exactly }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const plan = auth.plan;
        const product = plan?.plan_data?.product || null;

        // HARD GATE — angles must be locked before ANY creative is generated.
        // The angle direction is a decision Blot makes WITH the user; locking
        // (lock_creative_angles) seeds the ad boxes. Generating before that skips
        // the angle conversation entirely — the exact bug where Blot jumped
        // straight to building after the user merely shared images. Seeded boxes
        // (creatives.length > 0) is the reliable signal that lock ran. The prompt
        // alone proved unreliable here, so enforce it deterministically.
        const { creatives } = await loadDraft(supabase, userId, planId);
        if (!Array.isArray(creatives) || creatives.length === 0) {
          return JSON.stringify({
            error: "angles_not_locked",
            suggestion:
              "STOP — do not generate yet. The angle direction hasn't been locked. Work it out WITH the user first: propose the angle(s), get their explicit agreement, then call lock_creative_angles to seed the boxes. Only after the boxes exist can you build creatives. Sharing images is not agreement on angles.",
          });
        }

        // Seed images are resolved SERVER-SIDE from what the user shared this
        // conversation (ctx.creativeSeedImages, assembled in runBlot) — the model
        // never echoes URLs, so it can't corrupt the tool_use JSON with a botched
        // 200-char signed URL (the bug that 400'd the turn). When nothing was
        // shared, we do NOT block: generateOneCreative falls back to the
        // campaign's product image (the base of every creative), so Blot never
        // has to ask for a product photo it can pull from the catalog. Shared
        // images, when present, take precedence as the seed.
        const seeds = Array.isArray(ctx.creativeSeedImages) ? ctx.creativeSeedImages : [];
        const seedUrls = seeds.map((s) => s.url).filter(Boolean);

        // COPY mode: the shared image is a reference AD to imitate, NOT a product
        // seed. Pass it as referenceAdUrls and leave productImageUrls empty so
        // generateOneCreative resolves the campaign's REAL product from the
        // catalog and locks THAT into the recreated look (the bug was the shared
        // competitor ad being treated as the product). Needs an actual shared ad.
        const isCopy = copy_reference_ad === true && seedUrls.length > 0 && use_image_as_is !== true;

        const { imageResult, generatedCopy, instruction, error } = await generateOneCreative({
          ctx,
          supabase,
          userId,
          plan,
          product,
          angle,
          adIndex: ad_index,
          productImageUrls: isCopy ? [] : seedUrls,
          productIds: isCopy ? null : seeds.map((s) => s.productId || null),
          referenceAdUrls: isCopy ? seedUrls : [],
          // Only meaningful on the copy path; ignored everywhere else.
          replicateExactly: isCopy && replicate_exactly === true,
          scenePrompt: scene_prompt,
          headlineInImage: headline_in_image,
          useImageAsIs: use_image_as_is === true,
        });

        if (error === "no_product_image") {
          return JSON.stringify({
            error: "No product image available to build from.",
            suggestion: "This product has no image on file yet. Ask the user to share a product photo, or add an image to the product in the catalog, then build.",
          });
        }
        if (!imageResult?.ok) {
          return JSON.stringify({ error: imageResult?.error, suggestion: imageResult?.suggestion });
        }

        // Resolve the concrete box this creative targets (explicit ad_index, else
        // the next open box for the angle) so the card's "Use creative for Ad N"
        // label is definite instead of deferring the choice to click time.
        // (creatives loaded above at the angles-locked gate — reuse it.)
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
          prompt: instruction,
          creativeContext,
          width: imageResult.width || null,
          height: imageResult.height || null,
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
