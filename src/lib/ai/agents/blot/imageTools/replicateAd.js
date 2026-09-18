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
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { buildReplicationInstruction } from "@/lib/ads/creative/buildReplicationInstruction";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { resolveImageByName } from "@/lib/ai/shared/imageManifest";
import { resolveReplicationImages } from "./resolveReplicationImages";
import { measureImageRatio } from "@/lib/ads/creative/measureImageRatio";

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
      reference_image_name: z.string().optional().describe(
        "The ad to replicate, BY NAME, exactly as written in the list of images the " +
        "owner has shared. This is how you settle which image is which — pass it " +
        "whenever they have told you, in any words, which one to copy. Prefer this " +
        "over reference_image_url always: a name is short enough to get right.",
      ),
      element_image_names: z.array(z.string()).optional().describe(
        "The owner's OWN images to feature, by name, from that same list. Pass these " +
        "when they have said which of their images goes in the ad.",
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
      no_product_photo_ok: z.boolean().optional().describe(
        "Set true ONLY after the user has explicitly agreed to an ad built without a " +
        "product photo — their logo goes where the reference's logo is, and the HERO " +
        "IMAGE is invented rather than swapped in. Leave it unset otherwise: a plain " +
        "call with nothing to feature comes back with the question to ask them, it " +
        "does not fail. Their agreement is the only thing that sets this.",
      ),
    }),
    execute: async ({ fidelity, reference_image_url, reference_image_name, element_image_urls, element_image_names, element_roles, prompt, headline, no_product_photo_ok }) => {
      try {
        // Fill whichever roles the model left open from what the user has
        // actually shared. Explicit args always win — this only covers the gap.
        let referenceUrl = reference_image_url || null;
        let elementUrls = (element_image_urls || []).filter(Boolean);

        /**
         * ⚠️ A NAME IS HOW THE OWNER'S ANSWER REACHES THE SERVER, AND WITHOUT IT
         * THE CLARIFY BELOW IS A LOOP. resolveReplicationImages re-derives roles
         * from history every call, so when it can't tell, Blot asks, the owner
         * answers in words, Blot calls again — and the identical inputs produce
         * the identical "I can't tell". Observed live 2026-09-17: three asks in a
         * row, the last one after the owner named the exact file. The url input
         * could never settle it either, because the model is told (correctly) not
         * to retype a 200-char signed url. The name is the one handle it can
         * carry, so it is resolved first and beats everything below.
         */
        const manifest = Array.isArray(context?.imageManifest) ? context.imageManifest : [];
        if (!referenceUrl && reference_image_name) {
          const hit = resolveImageByName(manifest, reference_image_name);
          if (!hit) {
            return JSON.stringify({
              error: "unknown_image_name",
              unknown: [reference_image_name],
              images_available: manifest.map((e) => e.name),
              suggestion: "That name isn't in this conversation. Use one of images_available exactly as written.",
            });
          }
          referenceUrl = hit.url;
        }
        if (elementUrls.length === 0 && Array.isArray(element_image_names) && element_image_names.length) {
          const hits = element_image_names.map((n) => resolveImageByName(manifest, n)).filter(Boolean);
          if (hits.length) elementUrls = hits.map((h) => h.url);
        }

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
              images_available: manifest.map((e) => e.name),
              suggestion:
                "Do NOT call this tool again yet, and do not guess. Ask the user, in one " +
                "short line, which of these is the ad to replicate and which is their " +
                "product: " + resolved.candidates.map((c) => c.label).join(", ") + ". " +
                "When they answer, call replicate_ad again WITH reference_image_name set " +
                "to the name they chose, from images_available — that is the only thing " +
                "that carries their answer back here. Calling again without it asks them " +
                "the same question a second time.",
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
        // The advertiser's own mark, appended LAST so the instruction's ordinals
        // line up with the image array. Same fix as the campaign replication path:
        // "leave out the reference's logo and write the brand name as the user's
        // own" is impossible without the artwork, and the model resolves it by
        // keeping the reference brand's logo.
        //
        // ⚠️ Resolved BEFORE the nothing-to-feature check, not after. It used to sit
        // below, so a business whose only stored artwork is its logo was told "no
        // product image to feature" and asked to go find an image it had already
        // uploaded. The logo is the thing that makes a productless replication
        // possible; the check cannot run before we know whether we have one.
        const logoUrl = await resolveBrandLogoUrl(context?.supabase, context?.userId);

        if (elementUrls.length === 0) {
          if (!logoUrl) {
            return JSON.stringify({
              error: "No product image to feature.",
              suggestion: "Ask the user which product this is for — they can @-mention it from their catalog.",
            });
          }
          // A logo alone IS buildable — buildReplicationInstruction keys on whether
          // there is a SUBJECT, and with only a logo it copies the layout, stamps
          // the mark, and re-renders the hero area for this advertiser. The campaign
          // path (generateOneCreative) already does exactly this.
          //
          // But the hero of the ad is then INVENTED, and that is the user's call to
          // make, not ours — for a physical product it would be plainly wrong, and
          // even for a service it is not something to discover after we spent the
          // generation. So a plain call comes back with the question; only their
          // explicit yes (no_product_photo_ok) renders.
          if (!no_product_photo_ok) {
            return JSON.stringify({
              needs_clarification: "no_product_photo",
              what_we_would_do:
                "Copy the reference's layout and text placement, put their logo where the " +
                "reference's logo is, and INVENT the hero image — there is no product photo " +
                "on file to swap in.",
              suggestion:
                "Do NOT call this tool again yet. Tell the user, in one short line, that there " +
                "is no product photo on file, so you would keep the layout and their logo but " +
                "make up the main image — and ask whether to go ahead or whether they would " +
                "rather send a screenshot or photo for that spot. If they say go, call " +
                "replicate_ad again with no_product_photo_ok: true. If they send an image, " +
                "call it again plainly and the server will feature what they sent.",
            });
          }
        }

        const elements = elementUrls.map((_, i) => ({
          role: element_roles?.[i] || null,
        }));
        const instruction = buildReplicationInstruction({
          elements: [...elements, ...(logoUrl ? [{ role: "logo" }] : [])],
          prompt: prompt || null,
          headline: headline || null,
          fidelity,
          brandName: context?.brandKit?.business_name || null,
        });

        // Order matters: reference first (style), then the locked elements.
        // needsText: an ad being replicated is text-heavy by definition — the
        // headline, badge, and offer bar ARE the layout. Without this the model
        // picker is free to choose something that can't render legible in-image
        // text, and the replication comes back as a bare product render.
        // Progress starts inside renderCreative, past the resolution +
        // clarification gates above: a turn that stops to ask which image is the
        // reference should not flash a checklist.
        // Keep the reference's own shape rather than trusting the model to
        // follow it. Left unpinned, a square reference comes back slightly off
        // square (1104x960 in testing) and Meta crops the layout we just
        // reproduced. Unmeasurable → omit, which is the old behaviour.
        const referenceRatio = await measureImageRatio(referenceUrl);
        // ⚠️ GATED 2026-08-16. This tool shipped a live replication with its
        // headline rendered TWICE — once on the outer field, once inside the card —
        // because the chat tools called renderCreative directly and only the
        // campaign build was ever checked.
        const result = await renderCreativeChecked({
          advertiser: context?.brandKit?.business_name || null,
          headline: headline || null,
          // One image: somebody is waiting. See renderCreativeChecked's header
          // for the measurement and generateAdImage for the same call.
          enabled: false,
          meter: context?.meter,
          progressLabels: ["Recreating that ad"],
          renderArgs: {
          intent: "replicate",
          approvedPrompt: instruction,
          imageUrls: [referenceUrl, ...elementUrls, ...(logoUrl ? [logoUrl] : [])],
          ...(referenceRatio ? { aspectRatio: referenceRatio } : {}),
          needsText: true,
          model: context?.imageModel,
          ctx: context,
          errorCopy: { error: "Couldn't replicate that ad." },
          destination: {
            kind: "chat",
            // Both fidelities are "replicated" — the exact/inspired distinction is
            // already carried by the recorded instruction, and no consumer branches
            // on it. (Note "replicated" predates DERIVATION_TYPES and isn't listed
            // there; validation only checks it's a string. Not widening that gap.)
            derivationType: "replicated",
            prompt: prompt || null,
            // The assembled instruction, not just the user's optional tweak — the
            // only record of which fidelity ran and what the model was told.
            // renderCreative defaults generationPrompt to the approved text, so
            // this is belt-and-braces rather than load-bearing.
            generationPrompt: instruction,
            // inherit if built on a prior creative. Null on a productless
            // replication — there is no element image to have descended from,
            // and undefined would read as "not supplied" rather than "none".
            sourceImageUrl: elementUrls[0] || null,
          },
          },
        });
        if (!result.ok) {
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }
        return JSON.stringify({ generated_images: [result.entry] });
      } catch (err) {
        return JSON.stringify({
          error: "Couldn't replicate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
