/**
 * ask_redraw_options: the one quick question before Blot makes or remakes a draft ad's picture.
 *
 * Clicking Regenerate is not a brief, and a blind re-roll spends the owner's credits to land
 * somewhere they did not choose. So Blot asks first, in chat, where they can answer in a sentence,
 * drop in an image, or hand it back ("you pick").
 *
 * ⚠️ ONE SHORT QUESTION, THE OWNER'S FIRST SAY (owner call 2026-10-03). The picture alone asks what
 * to change; the entire ad, or a new ad not built yet, asks about the angle in the same breath. The
 * wording is in adAsk.js. This tool renders nothing and generates nothing.
 */

import { tool } from "ai";
import { z } from "zod";
import { resolveAdIndex } from "./resolveAdIndex";
import { resolveAdMediaType } from "../generation/regenerateAdMedia";
import { verifyPlan, resolvePlanId } from "./sharedHelpers";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { pictureAsk, wholeAdAsk, REGEN_ANSWERS, BUILD_ANSWERS } from "./adAsk";
import { MIN_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { VIDEO_COMING_SOON_REPLY } from "@/lib/ads/creative/videoAdsEnabled";
import { isButtonWholeAd } from "./buttonRequests";

export function createAskRedrawOptionsTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  return tool({
    description:
      "Get the one quick question to ask before making or remaking a draft ad's picture, then ask it in chat and stop. "
      + "CALL IT FIRST when the ask is bare: the Regenerate-ad button, the redraw button on an approval card, "
      + "'regenerate the image', 'try another', or building an ad that has nothing yet ('Let's build Ad 4'). "
      + "SKIP IT when they already said what they want, dropped in an image for it, or said 'you pick': go straight "
      + "to propose_ad_regeneration (or build_ad_from_idea for an ad not built yet). Copy-only redos need no ask.",
    // ⚠️ NO `reason` FIELD: the model wrote its opener into it and both printed.
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      whole_ad: z.boolean().optional().describe("True for the ENTIRE ad again (the Regenerate picker's \"Entire ad\"): the question covers its angle too."),
    }),
    execute: async ({ ad_index, whole_ad }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      try {
        const auth = await verifyPlan(supabase, userId, resolved.planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });
        const adIndex = resolveAdIndex({ explicit: ad_index, ctxActive: activeAdIndex, userMessage: ctx?.userMessage ?? null });
        if (adIndex == null) return JSON.stringify({ error: "no_focused_ad", hint: "Ask the user which ad they mean." });
        const { data: draft } = await supabase.from("creative_cohort_drafts").select("creatives")
          .eq("plan_id", resolved.planId).eq("user_id", userId).maybeSingle();
        const box = (draft?.creatives || []).find((c) => c?.ad_index === adIndex);
        if (!box) return JSON.stringify({ error: "ad_index_not_found", ad_index: adIndex });
        const currentAngle = box?.angle?.label || null;
        const siblingAngles = (draft?.creatives || []).filter((c) => c?.ad_index !== adIndex && c?.angle?.label).map((c) => c.angle.label);
        // An ad not built yet is a new ad: what it argues and what it shows, then build_ad_from_idea.
        // ⚠️ NOT A BUILT AD SWITCHED TO A CAROUSEL (live test 2026-10-05): its old picture is card 1 and
        // it is short of cards, so it read as unbuilt and Blot asked about a whole new ad. It needs
        // its cards, which the carousel redo writes.
        const switched = box.media_type === "carousel" && Boolean(box.asset_id || (box.cards || []).some((c) => c?.asset_id));
        if (deriveStatus(box) !== "complete" && !switched) {
          return JSON.stringify({ ad_index: adIndex, new_ad: true, sibling_angles: siblingAngles, suggestion: `${wholeAdAsk({ adNumber: adIndex + 1 })} ${BUILD_ANSWERS}` });
        }
        // The drawer's "Entire ad" says so itself, whatever the model passed.
        if (whole_ad || isButtonWholeAd(ctx?.userMessage)) {
          return JSON.stringify({
            ad_index: adIndex, current_angle: currentAngle, sibling_angles: siblingAngles,
            suggestion: `${wholeAdAsk({ currentAngle })} ${REGEN_ANSWERS} Add all three copy fields, and new_angle true unless they kept the argument.`,
          });
        }
        const mediaType = await resolveAdMediaType(supabase, userId, box);
        if (mediaType === "video") {
          return JSON.stringify({ ad_index: adIndex, media_type: "video", suggestion: `This ad is their own video. ${VIDEO_COMING_SOON_REPLY} Ask nothing about the picture; they can swap in another clip on the Ads page, or have the copy rewritten.` });
        }
        const short = mediaType === "carousel" && (box.cards || []).filter((c) => c?.asset_id).length < MIN_CAROUSEL_CARDS;
        return JSON.stringify({ ad_index: adIndex, media_type: mediaType, current_angle: currentAngle, suggestion: `${pictureAsk({ mediaType, short })} ${REGEN_ANSWERS}` });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "ask_redraw_options_failed" });
      }
    },
  });
}
