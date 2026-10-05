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

import { isV2 } from "@/lib/ads/creative/v2/flag";
import { tool } from "ai";
import { z } from "zod";
import { emitGeneratedImage } from "../../imageTools/emitGeneratedImage";
import { narrowSeedsToNames } from "@/lib/ai/shared/imageManifest";
import { startImageProgress, clearImageProgress } from "../../imageTools/imageProgress";
import { isCreativeStarted, deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { verifyPlan, resolvePlanId, loadDraft } from "./sharedHelpers";
import { generateOneCreative } from "../generation/generateOneCreative";
import { buildCreativeContext } from "../generation/buildCreativeContext";
import { resolveTargetAdIndex } from "../generation/resolveTargetAdIndex";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";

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
          awareness: z.string().optional(),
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
      use_images: z
        .array(z.string())
        .optional()
        .describe("Which shared images to build from, BY NAME, exactly as the names are written in the list of images the owner has shared. Pass this whenever they point at a particular picture — \"use the first one\", \"the one from earlier\", \"not that one, this one\" — so the right image is used instead of simply the most recent. Omit it when they haven't singled one out, and everything they've shared is used as before. Names only; never a URL."),
    }),
    execute: async ({ angle, ad_index, scene_prompt, headline_in_image, use_image_as_is, copy_reference_ad, replicate_exactly, use_images }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const plan = auth.plan;
        const product = getPlanProductForCreative(plan?.plan_data);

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
        const allSeeds = Array.isArray(ctx.creativeSeedImages) ? ctx.creativeSeedImages : [];

        /**
         * The owner pointed at a particular picture, and Blot named it.
         *
         * ⚠️ NAMES, NOT URLS, AND THAT IS THE WHOLE TRICK. A signed url is ~200
         * opaque characters; making the model echo one is what used to corrupt
         * the tool_use JSON and 400 the turn. A name is short enough to reproduce
         * exactly, and wrong enough to CATCH when it isn't — an unknown name
         * stops here with the real list instead of quietly generating from
         * whatever was most recent.
         *
         * ⚠️ AND THIS IS THE ONLY WAY A RETRACTED IMAGE STOPS BEING USED. Seeds
         * are otherwise everything shared this conversation in recency order, so
         * a reference the owner replaced still reached the image model as a
         * secondary seed. Naming the picture narrows the set to it.
         */
        let seeds = allSeeds;
        if (Array.isArray(use_images) && use_images.length > 0) {
          const manifest = Array.isArray(ctx.imageManifest) ? ctx.imageManifest : [];
          const narrowed = narrowSeedsToNames({ manifest, seeds: allSeeds, names: use_images });
          if (narrowed.unknown.length > 0) {
            return JSON.stringify({
              error: "unknown_image_name",
              unknown: narrowed.unknown,
              images_available: manifest.map((e) => e.name),
              suggestion:
                "Those names aren't in this conversation. Use one of images_available exactly as written, or omit use_images to build from everything the owner has shared.",
            });
          }
          seeds = narrowed.seeds;
        }

        const seedUrls = seeds.map((s) => s.url).filter(Boolean);

        // COPY mode: the shared image is a reference AD to imitate, NOT a product
        // seed. Pass it as referenceAdUrls and leave productImageUrls empty so
        // generateOneCreative resolves the campaign's REAL product from the
        // catalog and locks THAT into the recreated look (the bug was the shared
        // competitor ad being treated as the product). Needs an actual shared ad.
        const isCopy = copy_reference_ad === true && seedUrls.length > 0 && use_image_as_is !== true;

        // Resolve the concrete box BEFORE generating, not after. Two things key
        // off the real index and both were getting the wrong answer when the
        // model omitted ad_index: `techniqueForAdIndex` (which rotates the
        // staging — contrast, problem_moment, before_after, payoff_in_use — so
        // ads in a campaign don't all look alike) fell back to index 0 and gave
        // EVERY chat-built ad the same `contrast` staging; and the copy pass had
        // no way to see the ads already written for this angle.
        //
        // Precedence: an explicit ad_index from the model, else the box the user
        // has OPEN in the editor when it's still empty, else the first open box
        // for the angle. The middle rung is what the "Ask Blot to build it"
        // button means — the user pressed it on one specific empty box — and
        // without it the angle fallback quietly picked the first empty ad while
        // every OTHER image path bound to the focused one, so the reply named a
        // different ad than the card's button did. Only when the focused box is
        // still empty: a focused box that's already built is the user reading an
        // ad, not ordering one, and pinning to it would overwrite finished work.
        const focusedEmptyAdIndex = (() => {
          if (!Number.isInteger(ctx.activeAdIndex)) return null;
          const box = creatives.find((c) => c?.ad_index === ctx.activeAdIndex);
          return box && !isCreativeStarted(box) ? box.ad_index : null;
        })();
        const targetAdIndex = resolveTargetAdIndex(creatives, {
          adIndex: Number.isInteger(ad_index) ? ad_index : focusedEmptyAdIndex,
          angle,
        });
        const targetBox = creatives.find((c) => c?.ad_index === targetAdIndex) || null;

        // HARD GATE — a box with no angle has had no conversation behind it.
        // Boxes seeded by lock_creative_angles carry the direction the user
        // agreed to; a box added later from the Ads page carries angle: null,
        // because nothing has agreed anything for it yet. Without this gate the
        // model treats an empty box as a build order, invents its own angle, and
        // generates on the first turn — skipping the whole gathering step (their
        // idea, their images, drop-in vs replicate vs generate). Same reasoning
        // as the angles_not_locked gate above: prose alone did not hold here.
        if (targetBox && !targetBox.angle) {
          return JSON.stringify({
            error: "angle_not_agreed_for_this_ad",
            ad_index: targetBox.ad_index,
            suggestion:
              "STOP, nothing was generated. This ad was added after the campaign was planned, so it has no idea yet. "
              + "Unless they already said what they want for it, call ask_redraw_options with this ad_index and ask its one quick question. "
              + "Their answer builds it with build_ad_from_idea, in the editor, a different bet from the campaign's other ads.",
          });
        }
        // ⚠️ ONE WAY TO BUILD AN AD THE AD WRITER WROTE (2026-10-05). Such an ad builds in the editor
        // (build_ad_from_idea, or generate_remaining_creatives for every open ad); this tool would draw it
        // again as a chat card waiting on a "Use this creative" click, a second road to the same ad.
        if (targetBox && isV2(targetBox.angle)) {
          const built = deriveStatus(targetBox) === "complete";
          return JSON.stringify({
            error: "build_in_the_editor",
            ad_index: targetBox.ad_index,
            suggestion: built
              ? "Nothing was generated. This ad is built; a new version of it is propose_ad_regeneration, after its quick question (ask_redraw_options)."
              : "Nothing was generated. This ad is written already and builds in the editor: call generate_remaining_creatives, "
                + "which draws every open ad. To change what it says first, ask its quick question (ask_redraw_options) and build it with build_ad_from_idea.",
          });
        }

        // Prefer the angle stored ON THE BOX. The tool's zod schema strips
        // `hook`, so the angle the model re-types here always arrives without the
        // opening line the user approved — and buildAdPrompt then falls back to
        // its generic hook-move menu, which is where the bland "sounds like the
        // other ads" copy comes from. The box's angle carries the real hook, so
        // merge it under the model's fields (the model's label/strategy still
        // wins where it set one).
        //
        // UNLESS they're different angles. The box's angle is the one the user
        // agreed to when it was locked; if the model hands us a different label
        // it's building the WRONG ad for this box (it picked another ad's angle,
        // usually the first in the roll call) and merging would splice one
        // angle's label onto another's strategy fields. The box wins outright,
        // and the tool result says so, so the reply names what was actually
        // built. Changing an ad's angle is lock_creative_angles' job, not a side
        // effect of a build.
        const sameAngle = (a, b) =>
          typeof a === "string" && typeof b === "string"
          && a.trim().toLowerCase() === b.trim().toLowerCase();
        const angleOverridden = !!targetBox?.angle?.label
          && !!angle?.label
          && !sameAngle(targetBox.angle.label, angle.label);
        const effectiveAngle = targetBox?.angle
          ? (angleOverridden
              ? targetBox.angle
              : { ...targetBox.angle, ...angle, hook: angle?.hook || targetBox.angle.hook || null })
          : angle;

        // The ads already written for this angle, so the copy pass opens
        // DIFFERENTLY instead of restating the same line. Same read
        // propose_ad_regeneration uses. Without it the only thing keeping a new ad
        // distinct is prose in the chat prompt, with the sibling ads sitting
        // right there in context to imitate.
        const priorAdsInAngle = targetBox
          ? creatives.filter(
              (c) =>
                c?.ad_index !== targetAdIndex
                && c?.angle?.label
                && effectiveAngle?.label
                && c.angle.label === effectiveAngle.label,
            )
          : [];

        // One step, not two: the image and the copy run concurrently inside
        // generateOneCreative, so splitting them would show a checklist that
        // doesn't match the work.
        const progress = startImageProgress(ctx, ["Building the ad image and copy"]);
        const { imageResult, generatedCopy, instruction, error } = await generateOneCreative({
          ctx,
          supabase,
          userId,
          plan,
          product,
          angle: effectiveAngle,
          adIndex: Number.isInteger(targetAdIndex) ? targetAdIndex : ad_index,
          priorAdsInAngle,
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
          progress.clear();
          return JSON.stringify({
            error: "No product image available to build from.",
            suggestion: "This product has no image on file yet. Ask the user to share a product photo, or add an image to the product in the catalog, then build.",
          });
        }
        if (!imageResult?.ok) {
          progress.clear();
          return JSON.stringify({ error: imageResult?.error, suggestion: imageResult?.suggestion });
        }
        progress.advance(1);

        const creativeContext = buildCreativeContext({
          planId,
          adIndex: targetAdIndex,
          angle: effectiveAngle,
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
          angle: effectiveAngle?.label,
          angle_overridden: angleOverridden,
          has_headline: creativeContext.copy.headlines.length > 0,
        });

        progress.finish();
        // built_for tells the model which ad this landed on, in the SAME numbers
        // the user sees. Without it the reply after the tool call was free to
        // name whichever ad the model had in its head, and the card's "Use
        // creative for Ad N" button would contradict it on screen.
        return JSON.stringify({
          generated_images: [entry],
          built_for: Number.isInteger(targetAdIndex)
            ? {
                ad_index: targetAdIndex,
                ad_number: targetAdIndex + 1,
                angle_label: effectiveAngle?.label || null,
                ...(angleOverridden
                  ? {
                      note:
                        `You passed the "${angle.label}" angle, but Ad ${targetAdIndex + 1} is locked to `
                        + `"${targetBox.angle.label}" — it was built with its OWN locked angle. Tell the user `
                        + `this is Ad ${targetAdIndex + 1}. If they want Ad ${targetAdIndex + 1} to argue something `
                        + "else, that's a re-lock (lock_creative_angles), not a rebuild.",
                    }
                  : {}),
                reminder: `Refer to this as Ad ${targetAdIndex + 1} — that's what the card's button says.`,
              }
            : null,
        });
      } catch (err) {
        clearImageProgress(ctx);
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
