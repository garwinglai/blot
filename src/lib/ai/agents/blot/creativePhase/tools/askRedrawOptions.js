/**
 * ask_redraw_options — the picker that stands between "regenerate" and spending
 * the user's credits.
 *
 * Clicking Regenerate is not a brief. The picture the user has came out of a
 * considered prompt, and a blind re-roll costs money to land somewhere they
 * didn't choose — a different scene, and (before the box stored its own words) a
 * silent one. The surprise was the problem, not the redraw.
 *
 * So the decision is made explicitly. This was briefly a clickable card, and a
 * card was the wrong shape: four fixed rows is a poll, and someone who bothers to
 * ask for a redraw usually has something specific in mind that no row can hold
 * ("same room, lose the split, show it being carried"). In chat they can pick an
 * option AND describe the shot in one sentence.
 *
 * So this tool renders nothing. It gathers what Blot needs to ask WELL — which ad,
 * and what words are on it today — and hands that over as facts. "Leave it to you"
 * stays on the list deliberately: plenty of people just want another take, and the
 * point is that they chose it rather than got it by default.
 */

import { tool } from "ai";
import { z } from "zod";
import { resolveAdIndex } from "./resolveAdIndex";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { readAdImageText } from "../generation/readAdImageText";
import { resolveAdMediaType } from "../generation/regenerateAdMedia";
import {
  resolveBusinessType,
  registerNamesForBusinessType,
} from "../generation/businessTypeRegisters";
import { verifyPlan, resolvePlanId } from "./sharedHelpers";

export function createAskRedrawOptionsTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  // The vocabulary of the redraw, typed by what this business sells.
  //
  // Two bugs here at once. `shot_kinds` was named in the suggestion below ("name
  // two or three of shot_kinds as examples") but was never actually put in the
  // payload, so the model was told to read a field that did not exist and
  // improvised — and the REGISTER_NAMES import that was supposed to supply it sat
  // unused. Worse, REGISTER_NAMES is ecommerce-only, so a software company would
  // have been offered "a before and after against whatever it replaces" and
  // "someone actually using it" for a product that is a screen.
  const shotKinds = registerNamesForBusinessType(
    resolveBusinessType({
      industry: ctx?.brandKit?.industry || ctx?.businessProfile?.industry || null,
      description: ctx?.brandKit?.business_description || ctx?.businessProfile?.business_description || null,
    }),
  );
  return tool({
    description:
      "Work out what to ASK the user before redrawing an ad's picture. Returns the options to "
      + "offer plus the words currently on the image, which you then put to them in chat. "
      + "CALL THIS FIRST whenever the ask to redraw a picture is bare — the Regenerate-ad button, "
      + "'regenerate the image', 'try another' — so they steer it instead of being surprised by "
      + "what comes back. This tool does NOT generate and does NOT render a card: you ask, they "
      + "answer in their own words, and their answer gives you overlay_mode, overlay_text and "
      + "image_direction for propose_ad_regeneration. "
      + "SKIP IT and go straight to propose_ad_regeneration when they already said what they want "
      + "('keep the headline, different room', 'no text this time') — re-asking someone who just "
      + "told you is worse than not asking. "
      + "This is for the PICTURE only. Regenerating copy fields needs no ask.",
    // ⚠️ NO `reason` FIELD, DELIBERATELY. It took an opening line, echoed it
    // straight back, and nothing else read it — so the model wrote its opener
    // twice and both printed: "Before I redraw it, quick question on the text"
    // followed by "Before I draw a new image for Ad 2, what should happen to...".
    // Observed on all three business types. The opener belongs in the reply, not
    // in a round trip through a tool.
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      whole_ad: z.boolean().optional().describe("True when they asked for the ENTIRE ad again (the Regenerate-ad button's \"Entire ad\"): the question is about its angle."),
    }),
    execute: async ({ ad_index, whole_ad }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const adIndex = resolveAdIndex({ explicit: ad_index, ctxActive: activeAdIndex });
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

        // The other ads' angles, so the question can offer to change what THIS ad
        // argues without proposing something a sibling already owns. A redraw is
        // usually the moment someone realises the ad is arguing the wrong thing,
        // and until now the only way to find out was to say so unprompted.
        const siblingAngles = (draft?.creatives || [])
          .filter((c) => c?.ad_index !== adIndex && c?.angle?.label)
          .map((c) => c.angle.label);

        // ⚠️ THE TEXT QUESTION ONLY MAKES SENSE ON A SINGLE IMAGE. A carousel's
        // headlines live on its cards, never burned into the pictures, so asking
        // what should happen to "the words on the image" offers a choice the
        // format cannot honour — and whichever they pick, the cards come back
        // wordless and the answer reads as ignored. Live 2026-08-17 the carousel
        // ask led with "keep the existing words on the new shot".
        const mediaType = await resolveAdMediaType(supabase, userId, box);
        const carriesWordsOnImage = mediaType === "image";

        // Only offer to keep words we can actually name. What we can name comes
        // from the box's own record when it has one, and otherwise from LOOKING
        // AT THE AD — the words were never really lost, they're printed on the
        // picture. Blot quotes the read back in chat, so a misread is caught by
        // the user before anything is generated.
        let overlay = carriesWordsOnImage ? box?.overlay || null : null;
        if (carriesWordsOnImage && !overlay?.text && box?.asset_id) {
          const urls = await resolveAssetUrls(supabase, userId, [box.asset_id]);
          overlay = (await readAdImageText(urls[box.asset_id])) || overlay;
        }
        // Headline only. readAdImageText also separates out callout labels and
        // the button, which is what keeps them OUT of the headline it returns —
        // but "keep the words" means the headline to a user, and quoting three
        // more strings back at them turns the question into noise.
        const currentWords = overlay?.text || null;
        const currentAngle = box?.angle?.label || null;

        // ⚠️ "ENTIRE AD" REOPENS THE ANGLE, ONE PART KEEPS IT (owner call 2026-10-02). The whole-ad
        // question is about what it argues; the ad writer then writes all of it.
        if (whole_ad) {
          return JSON.stringify({
            ad_index: adIndex, current_angle: currentAngle, sibling_angles: siblingAngles,
            suggestion:
              `ASK ONE QUESTION, IN CHAT, AND STOP. This ad argues "${currentAngle || "(not recorded)"}" (say it in plain words). `
              + "Ask whether to keep that argument with a completely fresh ad, argue something new (they can name it or describe it), "
              + "or leave it to you, in which case the ad writer picks a reason to buy none of the other ads argue. "
              + "Do not list or invent angles yourself. Then WAIT. Their answer goes to propose_ad_regeneration with "
              + "regenerate_media true, all three copy fields, owner_said quoting them, and new_angle true unless they chose to keep the argument.",
          });
        }

        return JSON.stringify({
          ad_index: adIndex,
          media_type: mediaType,
          current_words: currentWords,
          // The options, as facts for the model to put in its own words. This was
          // a clickable card, and a card was the wrong shape: four fixed rows is
          // a poll, and someone who asks for a redraw usually has something
          // specific in mind that no row can hold ("same room, no split, show it
          // being carried"). In chat they can pick AND describe in one sentence.
          //
          // On a carousel the text options are dropped rather than reworded: its
          // headlines are card fields the owner can edit directly, and the redraw
          // only ever touches pictures.
          options: [
            ...(carriesWordsOnImage
              ? [
                  currentWords
                    ? `keep the words that are on it now ("${currentWords}")`
                    : "tell you what the new image should say",
                  "have you write new words to fit the new shot",
                  "no text on it at all",
                ]
              : []),
            // ⚠️ NOT "and I'll surprise you". Leaving it to Blot decides the
            // DETAILS, and the shot is still described in one line before anything
            // is drawn (see propose_ad_regeneration's no_shot_agreed). Offering it
            // as a blank cheque would promise something the tool now refuses.
            // ⚠️ "YOU DECIDE" IS A FULL ANSWER on a single image (owner call 2026-10-02): the ad
            // writer redoes it. A carousel or video still says what it has in mind first.
            mediaType === "image"
              ? "leave it to you, and you'll make it stronger your way"
              : "leave the shot to you, and you'll say what you have in mind before drawing it",
          ],
          // The kinds of shot they're allowed to ask for, in this business's own
          // vocabulary. Named by the suggestion below, so it has to actually be here.
          shot_kinds: shotKinds,
          // What this ad argues today, and what its siblings argue. Offered as a
          // change they can make here, because a redraw is often really an
          // objection to the argument rather than to the picture.
          current_angle: box?.angle?.label || null,
          sibling_angles: siblingAngles,
          // How to ask. The no-words case used to tell the model to EXPLAIN the absence, and
          // it dutifully said "the image was built before the text was saved on
          // file" — a sentence about Blot's storage, to a customer, about the ad
          // they're paying for. Nobody outside this repo should ever learn that
          // the box has an overlay record. The option simply isn't offered.
          suggestion:
            "ASK NOW, IN CHAT, AND STOP. ONE opening line total — do not write a second sentence "
            + "restating the first. Then the options above as short bullets in "
            + "your own words. Then close by inviting a specific ask about the PICTURE, and name "
            + "two or three of shot_kinds as examples so they can see what they're allowed to ask "
            + "for — in plain English, not the labels as given (a physical product might get \"a "
            + "before and after against whatever it replaces\" or \"a close demo of it working\"; "
            + "software might get \"one card from the app, big enough to read\"). Examples drawn "
            + "from shot_kinds, NOT a second list of bullets: one short sentence, ending "
            + "with the fact that they can just describe the setting or mood instead. Someone who "
            + "asks for a redraw usually has something in mind, and it is almost never one of four "
            + "fixed choices. "
            + "In the same sentence, tell them they can drag in an ad they like and you'll build "
            + "from it. "
            // ⚠️ ONE PART KEEPS THE ANGLE (owner call 2026-10-02): they ticked the picture, not the
            // whole ad, so it is a variation arguing the same thing. Asking about the angle here re-asks
            // what the picker already answered; "Entire ad" is how they reopen it.
            + "They kept what the ad argues, so ask nothing about its angle or argument. "
            + "Then WAIT. Do not call propose_ad_regeneration in this turn. "
            + (carriesWordsOnImage
              ? (currentWords
                ? "Quote the current words back exactly as given so they can see what keeping them means. "
                : "Do not guess what the current image says. ")
              // The redraw touches PICTURES here. Asking what should happen to the
              // words offers a choice the format cannot honour, and every answer
              // comes back looking ignored.
              : "This ad is a CAROUSEL: its headlines sit on the cards, not on the pictures, and this "
                + "redraw changes the pictures only. Ask NOTHING about text on the image and do not "
                + "offer to keep, rewrite or remove it. Say in one clause that each card keeps its own "
                + "headline, and ask only about the shots. If they want the headlines changed, that is "
                + "an edit to the cards, not a redraw. ")
            + "Say NOTHING about what is or isn't saved, stored, on file, or available internally: "
            + "that's plumbing, and to a user it reads as a bug in something they pay for.",
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "ask_redraw_options_failed" });
      }
    },
  });
}

