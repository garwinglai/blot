/**
 * planCohortBriefs — ONE LLM call that writes the COPY brief for a whole creative
 * set: each ad's opening hook, and whether a short line belongs on its image.
 *
 * Written together, with the set in view, for one reason: two ads on the same
 * angle must not open with the same line. That is a real cross-ad constraint and
 * text is where it belongs.
 *
 * What this deliberately does NOT do any more is write SCENES. Visual variety is
 * now structural — each ad is assigned a different staging technique by ad_index
 * (see angleDirection.js) and the image model designs the shot. Asking one model
 * to "spread the set" across four angles for the same product anchored it on one
 * idea, and the scenes it wrote (setting, props, lighting, camera, in 1-3
 * sentences) over-specified the image model into the same flat shot every time.
 * A one-line brief plus a locked product photo beats a written-out scene.
 *
 * It also names what the product REPLACES, when there is an obvious one. That is
 * a market-knowledge question (what does a washable pad displace?), so it belongs
 * to a text model that can see the product — not to the image model, which would
 * have to guess it while also composing the shot.
 *
 * Returns a map ad_index -> { hook, overlay_text, replaces }, or null on any
 * failure — a null just means each ad falls back to writing its own hook.
 *
 * Kill switch: CREATIVE_COHORT_BRIEF_ENABLED="false" (the older
 * CREATIVE_COHORT_DIVERSITY_ENABLED is still honored) skips the pass entirely.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildCohortBriefsPrompt } from "./buildCohortBriefsPrompt";

const COHORT_BRIEFS_TIMEOUT_MS = 45000;
const MAX_PRODUCT_IMAGES = 3;

export const cohortBriefsSchema = z.object({
  set_reasoning: z
    .string()
    .min(20)
    .describe(
      "How you're keeping the hooks distinct — the entry point each ad claims, so no two lead with the same idea.",
    ),
  briefs: z
    .array(
      z.object({
        ad_index: z.number().int(),
        hook: z
          .string()
          .min(3)
          .max(160)
          /**
           * ⚠️ AN APPROVED HOOK IS NOT REWRITTEN HERE — IT IS OVERWRITTEN BELOW.
           *
           * This used to read "a close variant is fine", and a close variant is exactly what
           * it got. Live 2026-09-23 the owner approved "An agency wants $2,000 a month to run
           * the ads you're already running" and the build shipped "An agency wants a monthly
           * retainer to run the ads you're already running" — the one concrete number gone,
           * while the picture (rendered from the frozen approved scene) still said $2,000. The
           * ad contradicted its own record, and nothing errored.
           *
           * A model cannot be asked to preserve a line; it can only be asked to like it. So
           * the ask is gone and the code decides: where a box carries an approved hook, that
           * string is copied back verbatim after this call. What the model writes here still
           * matters for an ad with NO approved hook, and the field stays required so the set
           * is written as a set.
           */
          .describe(
            "The one-line hook this ad's copy leads with — the first thing the viewer reads (~5-12 words). When the ad shows a LOCKED hook, repeat that line back here EXACTLY, character for character, and write the other fields around it. Otherwise write one: DISTINCT from every other ad in the set, grounded in the real buyer_reason + brand proof, no hype words, no invented stats.",
          ),
        replaces: z
          .string()
          .max(60)
          .optional()
          .describe(
            "The specific thing this product replaces for THIS buyer, as a plain noun phrase of 2-6 words (e.g. \"disposable pee pads\", \"a monthly cleaning service\"). Name it only when there is an obvious one you can see from the product and the angle; omit it entirely rather than guessing. Used to stage a side-by-side, so it must be a real, picturable object — never an abstraction like \"wasted money\".",
          ),
        overlay_text: z
          .string()
          .max(48)
          .optional()
          .describe(
            'Short line of text to render ON this ad\'s image — a few words, no sentences, and any figure in it is one of this advertiser\'s own. Write one for essentially EVERY ad: a feed gives under a second and the caption above the image is truncated, so a wordless image says nothing. Omit only when you have a real reason this specific ad is stronger silent. What varies between ads is the KIND of line, not whether it exists — a blunt stat or a scrawled note for a cold reader, a price for a ready one.',
          ),
        // ⚠️ WAS `cta`, AND IT RENDERED A DEAD BUTTON. Meta's Nonexistent Functionality
        // policy prohibits an ad image depicting an interactive element that does not work,
        // and Meta already draws the real call-to-action beneath the picture from
        // `call_to_action_type`. The renamed field fills the same space with a fact.
        reassurance: z
          .string()
          .max(28)
          .optional()
          /**
           * ## ⚠️ THE EXAMPLES WERE BEING SHIPPED AS CLAIMS
           *
           * This used to list "7-day free trial", "No credit card required", "Free
           * returns", "30% off your first order", "Cancel anytime" as illustrations of
           * SHAPE. The model read them as a menu and picked one. Live 2026-09-10 an ad
           * shipped reading "Free trial. No credit card." for a business that had
           * removed the no-card offer from its landing page, so Blot advertised terms
           * the owner does not offer — the same failure as the word "illegible" being
           * drawn because the brief said it.
           *
           * A concrete example inside a describe() is indistinguishable from an
           * instruction. So the examples are gone and the requirement is sourcing:
           * name where the fact came from or omit the field.
           */
          .describe(
            "OPTIONAL. The small line of fine print that removes the last objection before someone acts "
            + "— 2-5 words, and it must be a FACT about THIS business that you can point to in the "
            + "product record, the landing page read, the offer on this plan, or something the owner "
            + "typed in this conversation. If you cannot name where it came from, OMIT THIS FIELD. "
            + "Never carry over a term from another brand and never invent a trial, guarantee, "
            + "refund, discount or payment condition — an ad promising terms the business does not "
            + "offer is worse than an ad with no fine print. Only when this ad carries on-image text "
            + "at all. Meta draws this ad's real call-to-action beneath the picture, so the image "
            + "never asks a second time.",
          ),
        callouts: z
          .array(z.string().min(2).max(24))
          .max(2)
          .optional()
          .describe(
            'OPTIONAL up to 2 very short benefit labels to sit beside the product as callouts (e.g. "MACHINE WASHABLE", "10% VITAMIN C") — 1-3 words each, no sentences, no punctuation. Each must be a CONCRETE, verifiable attribute you can point at from the product, its specs, or a real review. Never a claim you cannot source, never a repeat of overlay_text, never a benefit already carried by the hook. Omit entirely rather than padding with a generic label like "HIGH QUALITY". Only rendered by layouts that have room for them.',
          ),
      }),
    )
    .min(1),
});

/**
 * @param {Object} args
 * @param {Object} args.creativeCtx  - the shared brand/business context
 * @param {Array}  args.boxes        - open cohort boxes ([{ ad_index, angle }])
 * @param {Object} [args.product]    - { title, description, ... }
 * @param {string[]} [args.productImageUrls] - representative product photo(s) for vision
 * @returns {Promise<Object|null>} map ad_index -> { hook, overlay_text, replaces }, or null
 */
export async function planCohortBriefs({
  creativeCtx,
  boxes,
  product = null,
  productImageUrls = [],
}) {
  try {
    const ads = (Array.isArray(boxes) ? boxes : [])
      .filter((b) => Number.isInteger(b?.ad_index))
      .map((b) => ({ ad_index: b.ad_index, angle: b.angle || {} }));
    if (ads.length === 0) return null;

    const images = (Array.isArray(productImageUrls) ? productImageUrls : [])
      .filter(Boolean)
      .slice(0, MAX_PRODUCT_IMAGES);

    const prompt = buildCohortBriefsPrompt({
      creativeCtx,
      ads,
      product,
      hasProductImage: images.length > 0,
    });

    // Multimodal when we have the product photo — a hook that names something
    // visibly true of the real object lands harder than one written from a title.
    const content = [{ type: "text", text: prompt }];
    for (const url of images) content.push({ type: "image", image: url });

    const callPromise = generateObjectWithFallback("chat", {
      schema: cohortBriefsSchema,
      messages: [{ role: "user", content }],
      temperature: 0.85,
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("cohort_briefs_timeout")), COHORT_BRIEFS_TIMEOUT_MS),
    );
    const { object } = await Promise.race([callPromise, timeoutPromise]);

    // The line the owner signed off, per ad. An approved hook is a decision, not a
    // suggestion, so it is restored verbatim below whatever the model wrote.
    const approvedHook = {};
    for (const a of ads) {
      const h = typeof a.angle?.hook === "string" ? a.angle.hook.trim() : "";
      if (h) approvedHook[a.ad_index] = h;
    }

    const byIndex = {};
    for (const b of object?.briefs || []) {
      const hook = typeof b?.hook === "string" ? b.hook.trim() : "";
      const overlayText = typeof b?.overlay_text === "string" ? b.overlay_text.trim() : "";
      const replaces = typeof b?.replaces === "string" ? b.replaces.trim() : "";
      // Callouts only ever RIDE ALONG with on-image text. Rendering them next to a
      // product in an ad that has no headline would put unattributed claims on the
      // image with nothing framing them, and the layouts that draw callouts are all
      // headline layouts anyway.
      const callouts = Array.isArray(b?.callouts)
        ? b.callouts.map((c) => (typeof c === "string" ? c.trim() : "")).filter(Boolean).slice(0, 2)
        : [];
      const reassurance = typeof b?.reassurance === "string" ? b.reassurance.trim() : "";
      if (Number.isInteger(b?.ad_index) && hook) {
        byIndex[b.ad_index] = {
          // ⚠️ THE APPROVAL WINS. See the note on `hook` in the schema above: the model is
          // asked to repeat a locked hook back, and this is what makes that a guarantee
          // rather than a hope. Only an ad with no approved hook keeps the written one.
          hook: approvedHook[b.ad_index] || hook,
          overlay_text: overlayText || null,
          replaces: replaces || null,
          // Both ride along with on-image text. A button or a benefit label on an
          // image that carries no headline reads as a broken ad, not a minimal one.
          callouts: overlayText && callouts.length ? callouts : [],
          reassurance: overlayText && reassurance ? reassurance : null,
        };
      }
    }
    return Object.keys(byIndex).length ? byIndex : null;
  } catch (err) {
    console.warn("[planCohortBriefs] failed:", err?.message);
    return null;
  }
}
