/**
 * propose_creative tool — the COMMIT step of a creative refresh, or of a new angle in its own ad set.
 *
 * Generation is separate and universal (generate_ad / edit_image, the normal save-to-library image
 * card). This tool does NOT generate. Once the owner has okayed a generated creative, call this with
 * the chosen image's id + the copy + the ad set, and it surfaces a standard campaign-action approval
 * card (CampaignActionApprovalCard renders the add_creative case). Approve → execute route →
 * addCreativeToAdSet. Keeping commit separate from generation removes the "which card?" ambiguity in
 * a universal chat — the approval card only appears when the owner explicitly commits.
 *
 * With `new_ad_set_name` the same card starts a new ad set instead (add_adset_with_creative):
 * a copy of ad_set_id's audience and settings, with this ad as its first. The card stays
 * anchored to that source ad set, which is what the execute route checks ownership against
 * and what completes the test_new_angle card.
 *
 * The image is referenced by its short envelope id (resolved to a URL server-side), so the model
 * never echoes a long signed URL (the tool_use 400 trap). Per feedback_no_hard_blocks the
 * learning-reset is a WARNING on the card, never a block.
 */

import { tool } from "ai";
import { z } from "zod";
import { chatGeneratedPrefix } from "@/services/assets/persistGeneratedImage";
import { compactFormatMenu } from "@/playbooks/formatSelectionPlaybook";
import { resolveAssetMedia } from "@/services/assets/resolveAssetUrls";
import { AWAITING_APPROVAL } from "./awaitingApproval";

const SIGNED_TTL = 60 * 60 * 24 * 30; // 30 days — the card may sit before the owner approves

async function resolveGeneratedImageUrl(supabase, userId, conversationId, imageId) {
  if (!supabase || !conversationId || !imageId) return null;
  // Storage is written synchronously at generation (the envelope id is the filename), so it's
  // findable even before the assistant message that carries the metadata persists at turn end.
  if (userId) {
    const prefix = chatGeneratedPrefix(userId, conversationId);
    const { data: files } = await supabase.storage.from("assets").list(prefix, { limit: 1000 });
    const file = (files || []).find((f) => f.name.startsWith(imageId));
    if (file) {
      const { data: signed } = await supabase.storage.from("assets").createSignedUrl(`${prefix}/${file.name}`, SIGNED_TTL);
      if (signed?.signedUrl) return signed.signedUrl;
    }
  }
  const { data } = await supabase
    .from("chat_messages").select("metadata")
    .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(30);
  for (const m of data || []) {
    const hit = (m.metadata?.generated_images || []).find((g) => g.id === imageId);
    if (hit?.url) return hit.url;
  }
  return null;
}

const NEW_AD_SET_WARNINGS = [
  {
    headline: "The new ad set starts Meta's learning phase from zero.",
    text: "It needs about 50 results over 7 days to settle, and delivery is uneven until then. Your other ad sets keep their learning.",
    source: "meta_documented",
    sources_cited: ["Meta Help Center — Learning phase"],
  },
];

/** The new ad set's part of the payload, or null when the ad joins the ad set itself. */
const age = (v) => (Number.isFinite(v) && v >= 13 && v <= 65 ? Math.round(v) : null);

export function newAdSetFields(name, dailyBudgetDollars, { ageMin, ageMax } = {}) {
  const clean = typeof name === "string" ? name.trim() : "";
  if (!clean) return null;
  const cents = Number.isFinite(dailyBudgetDollars) && dailyBudgetDollars > 0 ? Math.round(dailyBudgetDollars * 100) : null;
  const min = age(ageMin);
  const max = age(ageMax);
  return {
    new_adset_name: clean,
    ...(cents ? { new_daily_budget_cents: cents } : {}),
    ...(min ? { new_age_min: min } : {}),
    ...(max && (!min || max >= min) ? { new_age_max: max } : {}),
  };
}

export function createProposeCreativeTool(context) {
  const { hasCampaignContext, supabase, userId, conversationId } = context || {};

  return tool({
    description:
      "Add an already-generated creative to a live ad set — the COMMIT step, called once the owner " +
      "okays the creative. Does NOT generate (use generate_ad / edit_image for that). For a single-image " +
      "ad, pass the chosen image's id + headline. For a CAROUSEL, pass `cards` (2–10, each its own image " +
      "id + headline) and leave image_id/headline off — `message` is the shared primary text. Also pass " +
      "the ad set and copy. This surfaces a confirm step; on approval the ad is added. Adding a fresh ad " +
      "RESTARTS the ad set's learning phase (warned on the card).\n\n" +
      // Format is YOUR call from the creative + the message — not a rulebook.
      // For a VIDEO ad, pass video_asset_id (an existing clip in the library);
      // generate_ad makes images, not video, so a video here uses a clip the
      // owner already has.
      "FORMATS this tool can add: " + compactFormatMenu(["image", "video", "carousel"]) +
      ". You decide which fits — don't default to a single image out of habit. For a VIDEO ad, pass " +
      "video_asset_id (a clip already in the owner's library — generate_ad makes images, not video). For a " +
      "CAROUSEL, pass cards. Otherwise pass image_id for a single image.",
    inputSchema: z.object({
      ad_set_id: z.string().describe("Meta ad set ID to add the creative to (the recommended entity)"),
      ad_set_name: z.string().describe("Ad set name, for the card"),
      image_id: z.string().optional().describe("Single-image ad: the chosen generated image's id (from generate_ad's result, NOT its URL). Omit when passing `cards` or `video_asset_id`."),
      video_asset_id: z.string().optional().describe("Video ad: the asset id of a clip already in the owner's library (one they uploaded or shared). Runs the clip as a video ad. Omit for image/carousel."),
      headline: z.string().optional().describe("Single-image or video ad: the headline. Omit when passing `cards` (headlines live per-card)."),
      cards: z
        .array(
          z.object({
            image_id: z.string().describe("This card's generated image id"),
            headline: z.string().optional().describe("This card's headline"),
            description: z.string().optional().describe("This card's supporting line"),
            link: z.string().optional().describe("Optional per-card destination URL"),
          }),
        )
        .min(2)
        .max(10)
        .optional()
        .describe("CAROUSEL ad: 2–10 cards, each its own image + headline. When set, this is a carousel and image_id/headline are ignored."),
      message: z.string().min(1).describe("Primary text (the body copy; the shared message for a carousel)"),
      description: z.string().optional().describe("Single-image ad: optional supporting line under the headline"),
      cta_type: z.string().optional().describe("Meta CTA, e.g. LEARN_MORE, SHOP_NOW, SIGN_UP, GET_OFFER"),
      link: z.string().optional().describe("Destination URL — match the campaign's landing page from context"),
      // The creative memory. These two ride into the decision ledger and onto the
      // ad's record, so a future analysis can say "the problem-led angle you added
      // Aug 5 cut cost per result 18%" instead of just "an ad was added".
      angle: z
        .string()
        .describe("The strategic angle this creative tests, in 2-4 plain words you'd reuse to compare it against past ads (e.g. 'problem-led', 'social proof', 'price/value', 'founder story', 'before-after'). Recorded so future reads know what has been tried."),
      hook: z
        .string()
        .describe("The hook this creative leads with — the actual line or visual idea that stops the scroll, in your words. Recorded alongside the angle."),
      reason: z.string().min(10).describe("Why this creative, grounded in what's fatiguing or winning"),
      // A new angle in its own ad set (test_new_angle). ad_set_id/ad_set_name are then the ad set
      // it copies, and the ad becomes the new ad set's first.
      new_ad_set_name: z.string().optional().describe("Only for a new angle in its OWN ad set (a test_new_angle card): the new ad set's name. ad_set_id and ad_set_name are then the ad set whose audience and settings it copies. Omit to add the ad to ad_set_id itself."),
      new_ad_set_daily_budget: z.number().optional().describe("With new_ad_set_name, when the campaign sets budgets per ad set: the new ad set's daily budget in DOLLARS (50 for $50). Omit when the campaign holds the budget."),
      new_ad_set_age_min: z.number().optional().describe("With new_ad_set_name: the new ad set's minimum age, when the card (or the owner) changes it. Omit to keep the copied ad set's."),
      new_ad_set_age_max: z.number().optional().describe("With new_ad_set_name: the new ad set's maximum age, when the card (or the owner) changes it. Omit to keep the copied ad set's."),
    }),
    execute: async ({ ad_set_id, ad_set_name, image_id, video_asset_id, headline, cards, message, description, cta_type, link, angle, hook, reason, new_ad_set_name, new_ad_set_daily_budget, new_ad_set_age_min, new_ad_set_age_max }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({ error: "Open one of your campaigns first and I can add a creative to it." });
      }

      const newAdSet = newAdSetFields(new_ad_set_name, new_ad_set_daily_budget, { ageMin: new_ad_set_age_min, ageMax: new_ad_set_age_max });
      const warnings = newAdSet ? NEW_AD_SET_WARNINGS : [
        {
          headline: "This restarts Meta's learning phase.",
          text: "Adding a fresh ad to a live ad set is a significant edit, so the ad set re-learns — it must re-earn about 50 conversions over 7 days, and delivery is rougher until it does. Worth it when the current creative is fatiguing.",
          source: "meta_documented",
          sources_cited: ["Meta Help Center — Significant edits and learning phase"],
        },
      ];

      const basePayload = {
        ...newAdSet,
        action_type: newAdSet ? "add_adset_with_creative" : "add_creative",
        entity_type: "adset",
        entity_id: ad_set_id,
        entity_name: ad_set_name,
        message,
        ...(cta_type && { cta_type }),
        ...(link && { link }),
        ...(angle && { angle }),
        ...(hook && { hook }),
        reason,
        warnings,
        is_proactive: false,
      };

      // Video: run a clip the owner already has as a video ad. Blot makes no video (coming
      // soon), so the clip is one they uploaded or shared, in the library.
      if (video_asset_id) {
        const media = (await resolveAssetMedia(supabase, userId, [video_asset_id]))[video_asset_id];
        const videoUrl = media?.isVideo && media?.url ? media.url : null;
        if (!videoUrl) {
          return JSON.stringify({ error: "I couldn't find that video in their library. Pick a clip the owner uploaded or shared. Blot can't make videos yet." });
        }
        return JSON.stringify({
          status: AWAITING_APPROVAL,
          pending_action: {
            action: "campaign_action",
            payload: {
              ...basePayload,
              media_type: "video",
              video_url: videoUrl,
              ...(headline && { headline }),
              ...(description && { description }),
            },
            reason,
          },
        });
      }

      // Carousel: resolve each card's generated image → URL, dropping any that
      // don't resolve. Needs ≥2 to run.
      if (Array.isArray(cards) && cards.length >= 2) {
        const resolvedCards = [];
        for (const c of cards) {
          const url = await resolveGeneratedImageUrl(supabase, userId, conversationId, c.image_id);
          if (url) resolvedCards.push({ image_url: url, headline: c.headline, description: c.description, link: c.link });
        }
        if (resolvedCards.length < 2) {
          return JSON.stringify({ error: "I couldn't find at least 2 of those generated card images. Generate them first, then add the carousel." });
        }
        return JSON.stringify({
          status: AWAITING_APPROVAL,
          pending_action: {
            action: "campaign_action",
            payload: { ...basePayload, media_type: "carousel", cards: resolvedCards },
            reason,
          },
        });
      }

      // Single image.
      const image_url = await resolveGeneratedImageUrl(supabase, userId, conversationId, image_id);
      if (!image_url) {
        return JSON.stringify({ error: "I couldn't find that generated image. Generate it first, then add it." });
      }
      return JSON.stringify({
        status: AWAITING_APPROVAL,
        pending_action: {
          action: "campaign_action",
          payload: {
            ...basePayload,
            media_type: "image",
            image_url,
            ...(headline && { headline }),
            ...(description && { description }),
          },
          reason,
        },
      });
    },
  });
}
