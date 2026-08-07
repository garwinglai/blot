/**
 * ask_redraw_options — the picker that stands between "regenerate" and spending
 * the user's credits.
 *
 * Clicking Regenerate is not a brief. The picture the user has came out of a
 * considered prompt, and a blind re-roll costs money to land somewhere they
 * didn't choose — a different scene, and (before the box stored its own words) a
 * silent one. The surprise was the problem, not the redraw.
 *
 * So the decision is made explicitly, as rows the user picks: keep the words,
 * write new ones, go clean, or hand it back to Blot on purpose. "Your call" is a
 * real option, deliberately — plenty of people just want another take, and the
 * point is that they CHOSE that, not that they got it by default.
 *
 * This tool only SIGNALS the ask (prompt_for_choice envelope, same as
 * request_business_address). The rows come from the ad's own state: it can only
 * offer "keep the words" when it can say what those words are.
 */

import { tool } from "ai";
import { z } from "zod";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { readAdImageText } from "../generation/readAdImageText";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";

export function createAskRedrawOptionsTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  return tool({
    description:
      "Show the user their options BEFORE redrawing an ad's picture. Renders a card of choices: "
      + "keep the words that are on it, write new ones, no text at all, or let you decide. "
      + "CALL THIS FIRST whenever the ask to redraw a picture is bare — the Regenerate-ad button, "
      + "'regenerate the image', 'try another' — so the user picks instead of being surprised by "
      + "what comes back. Their answer tells you the overlay_mode for propose_ad_regeneration. "
      + "SKIP IT and go straight to propose_ad_regeneration when they already said what they want "
      + "('keep the headline, different room', 'no text this time') — re-asking someone who just "
      + "told you is worse than not asking. "
      + "This is for the PICTURE only. Regenerating copy fields needs no picker.",
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      reason: z
        .string()
        .max(200)
        .optional()
        .describe(
          "One short line in your own voice introducing the choice (e.g. \"Before I redraw this "
          + "one, what do you want to happen to the text on it?\"). Shown above the options.",
        ),
    }),
    execute: async ({ ad_index, reason }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const adIndex = await resolveAdIndex({
          explicit: ad_index,
          ctxActive: activeAdIndex,
          supabase, userId, planId,
        });
        if (adIndex == null) {
          return JSON.stringify({
            error: "no_focused_ad",
            hint: "ad_index was omitted and no ad is focused. Ask the user which ad they mean.",
          });
        }

        const { data: draft } = await supabase
          .from("creative_cohort_drafts")
          .select("creatives")
          .eq("plan_id", planId)
          .eq("user_id", userId)
          .maybeSingle();
        const box = (draft?.creatives || []).find((c) => c?.ad_index === adIndex);
        if (!box) return JSON.stringify({ error: "ad_index_not_found", ad_index: adIndex });

        // Only offer to keep words we can actually name. What we can name comes
        // from the box's own record when it has one, and otherwise from LOOKING
        // AT THE AD — the words were never really lost, they're printed on the
        // picture. The read is shown back on the card in quotes, so a misread is
        // caught by the user before anything is generated.
        let overlay = box?.overlay || null;
        if (!overlay?.text && box?.asset_id) {
          const urls = await resolveAssetUrls(supabase, userId, [box.asset_id]);
          overlay = (await readAdImageText(urls[box.asset_id])) || overlay;
        }
        // Headline only. readAdImageText also separates out callout labels and
        // the button, which is what keeps them OUT of the headline it returns —
        // but "keep the words" means the headline to a user, and quoting three
        // more strings back at them turns the card into noise.
        const currentWords = overlay?.text || null;

        return JSON.stringify({
          prompt_for_choice: "redraw_options",
          ad_index: adIndex,
          current_words: currentWords,
          reason: reason || null,
          // What the model is allowed to say while the card is on screen.
          //
          // The no-words case used to tell the model to EXPLAIN the absence, and
          // it dutifully said "the image was built before the text was saved on
          // file" — a sentence about Blot's storage, to a customer, about the ad
          // they're paying for. Nobody outside this repo should ever learn that
          // the box has an overlay record. The option simply isn't offered.
          suggestion: currentWords
            ? "The card is showing. One short line, then stop — do NOT list the options in prose, they're rows the user clicks. Wait for their pick."
            : "The card is showing. Ask, in one short question, what they want the new image to say. Do NOT list the options in prose — they're rows the user clicks. Say NOTHING about what is or isn't saved, stored, on file, or available internally: that's plumbing, and to a user it reads as a bug in something they pay for. Do not explain why 'keep the same words' isn't offered. Do not guess what the current image says.",
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "ask_redraw_options_failed" });
      }
    },
  });
}

async function resolveAdIndex({ explicit, ctxActive, supabase, userId, planId }) {
  if (typeof explicit === "number" && explicit >= 0) return explicit;
  if (typeof ctxActive === "number" && ctxActive >= 0) return ctxActive;
  try {
    const { phase } = await readPhaseStateOnly(supabase, userId, planId);
    if (typeof phase.last_active_ad_index === "number" && phase.last_active_ad_index >= 0) {
      return phase.last_active_ad_index;
    }
  } catch (_err) {
    /* fall through */
  }
  return null;
}
