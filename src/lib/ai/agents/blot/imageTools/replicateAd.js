/**
 * replicate_ad tool — recreate the STYLE of a reference ad (a competitor ad or
 * reel cover the user dragged in from Research) while featuring the user's OWN
 * elements: their product, their headshot, or both.
 *
 * e.g. "replicate this ad with my product", "make this ad but with my product
 * and my headshot instead of the model".
 *
 * Image-to-image with an ORDERED array. The reference is always the first image
 * (style source only — its text/logos/people are NOT copied); the user's element
 * images follow, each identity-locked. buildReplicationInstruction refers to the
 * images by position, so the order [reference, ...elements] is guaranteed here.
 *
 * Differs from:
 *  - generate_ad — builds a scene from TEXT around a product (no style reference).
 *  - compose_images — places a subject into a provided BACKGROUND (one subject,
 *    one scene). replicate_ad imitates a whole ad's look and can feature several
 *    locked elements (product + person) at once.
 */

import { tool } from "ai";
import { z } from "zod";
import { editImage as runEditImage } from "@/services/fal";
import { buildReplicationInstruction } from "@/lib/ads/creative/buildReplicationInstruction";
import { meterFor } from "@/lib/billing/credits";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { startImageProgress, clearImageProgress, SAVE_TO_LIBRARY_STEP } from "./imageProgress";
import { resolveReplicationImages } from "./resolveReplicationImages";

export function createReplicateAdTool(context) {
  return tool({
    description:
      "Recreate the look and feel of a reference ad while featuring the user's " +
      "OWN elements (their product and/or their headshot/person) instead of the " +
      "ones the reference shows. Use when the user drags in an example ad (often " +
      "a competitor ad or reel from Research) and asks to 'replicate this ad with " +
      "my product', or to swap in their product AND a person/headshot. Pass " +
      "reference_image_url (the ad to build from) and element_image_urls (the " +
      "user's product/person images to feature). Mark which elements are people " +
      "via element_roles so their face and likeness are preserved.\n\n" +
      "ASK BEFORE YOU CALL THIS. `fidelity` is the user's decision, not yours. " +
      "Unless they have already made it clear, ask them in one short line — " +
      "\"Replicate that layout exactly with your product and copy swapped in, or " +
      "make something in that style?\" — and wait for the answer. Only skip the " +
      "question when their wording already settles it (\"copy it exactly\", " +
      "\"same layout\" → exact; \"something like this\", \"inspired by\" → inspired).\n\n" +
      "For building a scene from text around a product, use generate_ad; for " +
      "placing a product into a background image, use compose_images.",
    inputSchema: z.object({
      fidelity: z.enum(["exact", "inspired"]).describe(
        "How closely to track the reference. NO DEFAULT ON PURPOSE — ask the user " +
        "first (see above).\n" +
        "  exact = keep the reference's layout, crop, lighting, palette, and text " +
        "placement, swapping in only their product and their words. Use when they " +
        "say 'replicate it exactly', 'same layout', 'just swap my product in'.\n" +
        "  inspired = recreate the look and feel but restage the scene. Use for " +
        "'something like this', 'in that style'.\n" +
        "Neither mode ever reproduces the reference's logo or brand name.",
      ),
      reference_image_url: z.string().url().optional().describe(
        "OPTIONAL — omit it and the server works out which shared image is the " +
        "reference ad. Only pass a url when you have one in front of you and it " +
        "is unambiguous. Never retype a long signed url from an earlier message; " +
        "leave this empty instead. The reference's logo, brand name, and " +
        "watermark are never reproduced in either fidelity.",
      ),
      element_image_urls: z.array(z.string().url()).optional().describe(
        "OPTIONAL — omit and the server resolves the user's own images (their " +
        "@-mentioned product, anything else they shared). Same rule as above: " +
        "don't retype urls from earlier messages.",
      ),
      element_roles: z.array(z.enum(["product", "person", "object"])).optional().describe(
        "Role for each element image, aligned by position with element_image_urls. " +
        "Mark a headshot/person as 'person' so their face and likeness stay locked; " +
        "default is 'product'.",
      ),
      prompt: z.string().optional().describe(
        "Optional direction in the user's terms (e.g. 'keep the product front and " +
        "center', 'make it sunnier'). Leave empty to imitate the reference faithfully. " +
        "On fidelity=exact, leave this EMPTY unless the user asked for a specific " +
        "change — any direction here pulls the result away from the layout they " +
        "asked you to keep.",
      ),
      headline: z.string().optional().describe(
        "Optional SHORT text to render in the image (e.g. '50% OFF'). Keep it brief. " +
        "On fidelity=exact this replaces the reference's headline in place, so pass " +
        "the user's own wording here; leaving it empty strips the reference's text " +
        "rather than keeping it.",
      ),
    }),
    execute: async ({ fidelity, reference_image_url, element_image_urls, element_roles, prompt, headline }) => {
      try {
        // Fill whichever roles the model left open from what the user has
        // actually shared. Explicit args always win — this only covers the gap.
        let referenceUrl = reference_image_url || null;
        let elementUrls = (element_image_urls || []).filter(Boolean);

        if (!referenceUrl || elementUrls.length === 0) {
          const resolved = resolveReplicationImages({
            history: context?.history || [],
            imageUrls: context?.imageUrls || [],
            referenceImageUrls: context?.referenceImageUrls || [],
            productImages: context?.referenceableProducts || [],
          });
          if (resolved.ambiguous && !referenceUrl) {
            // Never guess. Picking wrong spends a paid generation and builds the
            // user's ad around a competitor's product — far worse than asking.
            return JSON.stringify({
              needs_clarification: "which_image_is_the_reference",
              candidates: resolved.candidates.map((c) => c.label),
              suggestion:
                "Do NOT call this tool again yet, and do not guess. Ask the user, in one " +
                "short line, which of these is the ad to replicate and which is their " +
                "product: " + resolved.candidates.map((c) => c.label).join(", ") + ". " +
                "Once they say, call replicate_ad again — the server will use their answer.",
            });
          }
          referenceUrl = referenceUrl || resolved.reference;
          if (elementUrls.length === 0) elementUrls = resolved.elements;
        }

        if (!referenceUrl) {
          return JSON.stringify({
            error: "No reference ad to replicate.",
            suggestion: "Ask the user to share the ad they want replicated (they can drag one in from Research).",
          });
        }
        if (elementUrls.length === 0) {
          return JSON.stringify({
            error: "No product image to feature.",
            suggestion: "Ask the user which product this is for — they can @-mention it from their catalog.",
          });
        }

        const elements = elementUrls.map((_, i) => ({
          role: element_roles?.[i] || null,
        }));
        const instruction = buildReplicationInstruction({
          elements,
          prompt: prompt || null,
          headline: headline || null,
          fidelity,
        });

        // Order matters: reference first (style), then the locked elements.
        // needsText: an ad being replicated is text-heavy by definition — the
        // headline, badge, and offer bar ARE the layout. Without this the model
        // picker is free to choose something that can't render legible in-image
        // text, and the replication comes back as a bare product render.
        // Started here, past the resolution + clarification gates: a turn that
        // stops to ask which image is the reference should not flash a checklist.
        const progress = startImageProgress(context, ["Recreating that ad", SAVE_TO_LIBRARY_STEP]);
        const result = await runEditImage({
          imageUrls: [referenceUrl, ...elementUrls],
          instruction,
          model: context?.imageModel,
          needsText: true,
          meter: meterFor(context, "image"),
        });
        if (!result.ok) {
          progress.clear();
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }

        progress.advance(1);
        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: result.url,
          // Both fidelities are "replicated" — the exact/inspired distinction is
          // already carried by the recorded instruction, and no consumer branches
          // on it. (Note "replicated" predates DERIVATION_TYPES and isn't listed
          // there; validation only checks it's a string. Not widening that gap.)
          derivationType: "replicated",
          prompt: prompt || null,
          // The assembled instruction, not just the user's optional tweak — this
          // is the only record of which fidelity actually ran and what the model
          // was told. Without it a bad replication can only be diagnosed by
          // guessing from the output image.
          generationPrompt: instruction,
          sourceImageUrl: elementUrls[0], // inherit if built on a prior creative
          // Save on creation so build_campaign can bind this exact image by
          // asset id — a chat-only entry has no id and is silently dropped
          // at build, which is what produced a second, different ad image.
          autoSaveToLibrary: true,
        });
        progress.finish();
        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't replicate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
