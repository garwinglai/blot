/**
 * propose_ad_regeneration — regenerate parts of ONE ad and show them for
 * approval instead of writing them.
 *
 * The consent-gated sibling of apply_field_revision. Same production pipeline
 * (server-side generators with the full brand/angle context — the model supplies
 * INTENT, never the copy), but nothing lands on the ad: the new copy and the new
 * picture come back in a pending_action, the card renders them next to what's
 * there today with every part pre-checked, and the user picks what to keep.
 * Approving is what writes (CLAUDE.md human-in-the-loop).
 *
 * This is the tool behind the "Regenerate ad" button in the creative editor, and
 * the one to re-call when the user reacts to a card ("shorter headline", "try a
 * different scene") — each call emits a fresh card, so the conversation and the
 * card stay in step.
 *
 * ad_index is optional — when omitted, falls back to ctx.activeAdIndex (the ad
 * the user is focused on in the staged view), then phase_state.last_active_ad_index.
 */

import { tool } from "ai";
import { z } from "zod";
import { resolveAdIndex } from "./resolveAdIndex";
import { startImageProgress, clearImageProgress } from "../../imageTools/imageProgress";
import { verifyPlan, resolvePlanId } from "./sharedHelpers";
import { regenerateAdMedia, resolveAdMediaType } from "../generation/regenerateAdMedia";
import { regenerateV2, regeneratesOnV2 } from "../generation/regenerateV2";
import { COPY_FIELDS, buildCopyChange, buildMediaChange } from "../generation/buildRegenerationChanges";
import { collectReferenceImageUrls } from "@/lib/ai/shared/referenceImages";
import { resolveImageByName } from "@/lib/ai/shared/imageManifest";
import { isButtonRedraw, isButtonWholeAd, ASK_FIRST } from "./buttonRequests";
import { isRepeatRedraw, redrawFingerprint } from "../generation/repeatRedraw";
import { shotWasOnTheRecord } from "../generation/shotWasOnTheRecord";
import { getPhaseState, setPhaseState } from "../phaseState";
import { VIDEO_COMING_SOON_REPLY } from "@/lib/ads/creative/videoAdsEnabled";

export function createProposeAdRegenerationTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  return tool({
    description:
      "Regenerate parts of ONE ad and show them to the user for approval. Produces the new " +
      "copy and/or a new picture, then emits an approval card listing each part next to what " +
      "the ad has today, pre-checked, so the user can uncheck the ones they don't want and " +
      "click Approve. NOTHING is written to the ad until they do. " +
      "This is the ONLY way to change an existing ad's copy or picture — there is no tool " +
      "that writes to an ad directly, by design. Use it for any 'regenerate / redraft / redo / " +
      "rewrite / make it shorter / try another' ask, including the Regenerate-ad button in the " +
      "editor. Call it again whenever the user reacts to a card ('shorter headline', 'different " +
      "scene'); the newer card replaces the older one for that ad. " +
      "Set regenerate_media to redraw the ad's picture; its format is preserved (a carousel " +
      "stays a carousel; a video is their own clip and cannot be redrawn, since Blot makes no video yet). " +
      "ASK FIRST, ONE QUICK QUESTION. When the ask to redraw a picture is bare (the Regenerate-ad " +
      "button, the redraw button on a card, 'regenerate the image', 'try another'), call " +
      "ask_redraw_options FIRST, ask its question in chat, and STOP. Do NOT call this tool in the same turn. " +
      "Their answer is what to change (quote it in owner_said; anything about the shot also goes in " +
      "image_direction in their words), an image they dropped in to build from (reference_image_name), " +
      "their own finished ad (own_ad_image_name), or 'you decide', which is a full answer: quote it " +
      "in owner_said and Blot's ad writer decides what makes the ad stronger. " +
      "SKIP the ask when they already told you ('make it outdoors', 'same image but no text', " +
      "'shorter headline') — asking someone to repeat themselves is worse than not asking. " +
      "Copy-only regenerations never need the ask. " +
      "When the user drags in an ad and asks you to build from it, set use_reference — the url is " +
      "resolved server-side, so never retype it. NEVER claim you matched, copied or followed a " +
      "reference unless the result comes back with reference_used true. " +
      "PARTS KEEP THE ANGLE, THE ENTIRE AD CAN CHANGE IT. A redo of the picture or some lines is a " +
      "variation arguing the same thing: never ask about the angle. 'Regenerate the entire ad' reopens " +
      "it: call ask_redraw_options with whole_ad true and stop, then call this with regenerate_media, " +
      "every copy field, owner_said, and new_angle true unless they kept the argument. " +
      "Do NOT call it to answer a QUESTION. 'Why did you pick that headline?', 'is this too " +
      "long?', 'what does CTR mean' — answer in prose. Every call spends the user's credits, so " +
      "only regenerate when they asked for something different, not when they asked about " +
      "what's already there.",
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      fields: z
        .array(z.enum(COPY_FIELDS))
        .default([])
        .describe("Copy fields to regenerate. The server writes the new values — you only choose which."),
      regenerate_media: z
        .boolean()
        .default(false)
        .describe("Redraw the ad's image (or carousel images) in its existing format. A video ad cannot be redrawn: Blot makes no video yet."),
      overlay_mode: z
        .enum(["keep", "new", "none"])
        .default("keep")
        .describe(
          "What happens to the WORDS ON the picture when you redraw it. 'keep' (default) puts the "
          + "ad's existing words back on the new shot — a redraw is a new picture, not a new ad, so "
          + "this is what someone means when they just say 'try another image'. 'new' lets the art "
          + "director write words that fit the shot it designs. 'none' returns a clean image with no "
          + "text. ASK before assuming anything other than 'keep'.",
        ),
      overlay_text: z
        .string()
        .max(80)
        .optional()
        .describe(
          "Exact words to put on the picture, when the user told you what they want it to say. "
          + "Leave empty otherwise — do not invent a line to fill this.",
        ),
      owner_said: z
        .string()
        .max(400)
        .optional()
        .describe(
          "What the user said about what should change, quoted ('shorter headline', 'make it "
          + "outdoors', 'you decide'). The ad writer reads it. Never write it yourself.",
        ),
      image_direction: z
        .string()
        .max(300)
        .optional()
        .describe(
          "What they said about the shot, in their own words ('outdoors', 'show it in use', 'less "
          + "clutter'). Leave it empty when they left the picture to you.",
        ),
      new_angle: z
        .boolean()
        .optional()
        .describe("True only for the entire ad when they want it to argue something new (or left that to you). The ad writer writes a new argument with it."),
      use_reference: z
        .enum(["exact", "inspired"])
        .optional()
        .describe(
          "Set ONLY when the user pointed at an ad they shared and asked you to build from it "
          + "('make it look like this', 'same layout as the one I dragged in'). 'exact' is the same "
          + "layout and look with this advertiser's own words and product; 'inspired' keeps its "
          + "structure, look and feel and changes what is in it. It redraws the picture. The url is resolved server-side from what they actually "
          + "attached — never retype it. Leave empty otherwise: an ad shared earlier for some other "
          + "purpose must not quietly steer an unrelated redraw.",
        ),
      reference_image_name: z.string().optional().describe(
        "The image to build from, by its name in the list of images they shared (any image they dropped in and said to build from, "
        + "even one not flagged as a reference). With use_reference for how closely: 'exact' or 'inspired' (the default).",
      ),
      card_number: z.number().int().min(1).max(10).optional().describe(
        "On a carousel: the one card to redraw (1 is the first), when they named one. Leave it out to redraw the whole carousel.",
      ),
      own_ad_image_name: z.string().optional().describe(
        "Their own finished ad, by its name in the list of images they shared, when they want it to be this ad's picture as it is. "
        + "Nothing is drawn; the copy parts asked for are still rewritten.",
      ),
    }),
    execute: async ({ ad_index, fields, regenerate_media: askedRedraw, overlay_mode, overlay_text, owner_said, image_direction, use_reference, new_angle, reference_image_name, own_ad_image_name, card_number }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      // Their own finished ad replaces the picture, so it is a picture change even when not asked as a redraw.
      const regenerate_media = askedRedraw || Boolean(own_ad_image_name);
      const copyFields = Array.isArray(fields) ? [...new Set(fields)] : [];
      if (copyFields.length === 0 && !regenerate_media) {
        return JSON.stringify({
          error: "nothing_selected",
          hint: "Pick at least one copy field or set regenerate_media. Ask the user which parts they want redone.",
        });
      }

      // ⚠️ OFF THE V2 ROAD ONLY (see onV2 below): a carousel, a video, a reference ad.
      // ⚠️ NOTHING IS DRAWN THAT NOBODY HAS DESCRIBED. A redraw with an empty
      // direction is Blot picking the shot on its own and billing for it, and the
      // owner first learns what it chose when it is already paid for. The picture
      // they have was worth a considered prompt; the one replacing it is worth a
      // sentence. "Leave it to you" chooses the DETAILS — it is not a standing
      // instruction to spend without saying what for.
      //
      // Structural, not a rule in the description: the second half of this flow
      // (`skip the ask when they already told you`) reads as permission the moment
      // anything resembling a direction exists in the conversation, and the model
      // took it. Passing the shot back as image_direction is what makes it agreed
      // rather than assumed — and it is then on the record, and fingerprinted.
      // ⚠️ AND FILLING THE FIELD IS NOT THE SAME AS AGREEING IT. Asked for a
      // direction the model simply wrote one, so the shot still arrived described
      // only in the turn that already spent the money. The direction has to have
      // been on the record BEFORE this turn — said by the owner, or put to them
      // by Blot and survived a reply. See shotWasOnTheRecord.
      const direction = typeof image_direction === "string" ? image_direction.trim() : "";
      // ⚠️ THE CURRENT MESSAGE COUNTS, AND `history` DOES NOT CONTAIN IT. On the
      // first turn of a conversation history is empty, the check failed open, and
      // the gate was bypassed by the most ordinary case there is — someone opening
      // a chat and clicking Regenerate. Their own words are the whole record they
      // have; what is excluded is this turn's ASSISTANT output, which is exactly
      // the invention being guarded against.
      const record = [...(ctx?.history || []), { role: "user", content: ctx?.userMessage || "" }];
      const noShotAgreed = () => (regenerate_media && !shotWasOnTheRecord(direction, record)
        ? JSON.stringify({
          error: "no_shot_agreed",
          hint:
            "Nothing was generated and nothing was spent. Say, in ONE plain sentence, what you "
            + "would draw for this ad — the subject, the setting, the mood — and ask if they want "
            + "that or something else. Describe the picture, never the prompt: no hex codes, no "
            + "crop or aspect talk, no mention of layers, locks or plumbing. Then WAIT for their "
            + "reply. When they agree, call this again with that same shot as image_direction. "
            + "Writing a shot here for the first time does not count as telling them: they have to "
            + "have seen it. If they had already described what they wanted, pass THEIR words.",
        })
        : null);

      // A button press is never their answer: the picture is asked about first (buttonRequests.js).
      if (regenerate_media && !reference_image_name && !own_ad_image_name && !use_reference && isButtonRedraw(ctx?.userMessage)) {
        return ASK_FIRST(isButtonWholeAd(ctx?.userMessage));
      }

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const resolvedIndex = resolveAdIndex({ explicit: ad_index, ctxActive: activeAdIndex, userMessage: ctx?.userMessage ?? null });
        if (resolvedIndex == null) {
          return JSON.stringify({
            error: "no_focused_ad",
            hint: "ad_index was omitted and no ad is focused. Ask the user which ad they mean.",
          });
        }

        const { data: draft, error: loadErr } = await supabase
          .from("creative_cohort_drafts")
          .select("creatives, locked_state")
          .eq("plan_id", planId)
          .eq("user_id", userId)
          .maybeSingle();
        if (loadErr) return JSON.stringify({ error: loadErr.message });
        if (!draft) return JSON.stringify({ error: "draft_not_found" });

        const creatives = draft.creatives || [];
        const box = creatives.find((c) => c?.ad_index === resolvedIndex);
        if (!box) {
          return JSON.stringify({ error: "ad_index_not_found", ad_index: resolvedIndex });
        }

        // The ad they dragged in, resolved server-side from the composer's own
        // role tag — the same collector chat replication and build_campaign use,
        // so "which image is a reference ad" has one definition across all three.
        // Asked for but absent is a REFUSAL, not a silent downgrade: redrawing
        // without it produces a shot that ignores the whole request, and the only
        // honest move is to say the ad never arrived.
        // An image named in [IMAGES SHARED] wins: the owner can drop in any picture and say "build from this".
        const named = (name) => (name ? resolveImageByName(ctx?.imageManifest || [], name)?.url || null : null);
        const referenceUrl = named(reference_image_name) || (use_reference
          ? collectReferenceImageUrls({
              history: ctx?.history || [],
              referenceImageUrls: ctx?.referenceImageUrls || [],
            })[0] || null
          : null);
        const ownAdUrl = named(own_ad_image_name);
        if ((reference_image_name && !referenceUrl) || (own_ad_image_name && !ownAdUrl)) {
          return JSON.stringify({
            error: "image_not_found",
            images_available: (ctx?.imageManifest || []).map((e) => e.name),
            hint: "That name is not in the list of images they shared. Use one of images_available, or ask them to drop the image in again.",
          });
        }
        if (use_reference && !referenceUrl) {
          return JSON.stringify({
            error: "no_reference_attached",
            hint:
              "The user asked you to build from an ad they shared, but no reference ad is attached "
              + "to this conversation. Tell them you don't see it and ask them to drag it into the "
              + "message. Do NOT redraw without it and do NOT say you matched anything.",
          });
        }

        /**
         * ⚠️ THE V2 ROAD HAS NO SHOT GATE AND NO REPEAT GATE (owner call 2026-10-02). The ad writer
         * decides what to change when the owner hands it over, and each redo is written fresh, so
         * "you decide" twice is two takes, not the same brief billed twice. A carousel, a video and
         * the owner's own finished image keep both until they move (item 4).
         */
        const mediaType = await resolveAdMediaType(supabase, userId, box);
        const onV2 = regeneratesOnV2({ mediaType, box });
        const carousel = mediaType === "carousel";
        // Blot makes no video yet: an uploaded clip is never redrawn, and nothing is spent finding that out.
        if (regenerate_media && mediaType === "video") {
          return JSON.stringify({ error: "video_coming_soon", hint: `Nothing was generated. ${VIDEO_COMING_SOON_REPLY} They can swap in another clip of their own on the Ads page, and the copy can still be rewritten.` });
        }
        if (ownAdUrl && (!onV2 || carousel)) {
          return JSON.stringify({ error: "own_ad_needs_a_single_image", hint: "Their own ad can replace a single-image ad here. For a carousel or a video, tell them to swap it in on the Ads page." });
        }
        // A carousel is redrawn from its own cards; an ad to copy is a single image's.
        if (carousel && regenerate_media && referenceUrl) {
          return JSON.stringify({ error: "reference_needs_a_single_image", hint: "Nothing was generated. A carousel is redrawn from its own cards, not from an ad they shared. Tell them, and ask what they want different on the cards instead." });
        }
        const refused = onV2 ? null : noShotAgreed();
        if (refused) return refused;

        // ⚠️ THE SAME BRIEF TWICE IS A REFUSAL, NOT A RETRY. The picture they
        // have came out of this exact brief and they came back — running it again
        // spends their money to land in the same place. Structural, because the
        // tool description's "skip the ask when they already told you" reads as
        // permission the second time round and the model took it.
        const fingerprint = redrawFingerprint({
          adIndex: resolvedIndex,
          direction: image_direction,
          overlayMode: overlay_mode,
          overlayText: overlay_text,
          reference: use_reference,
        });
        const phaseState = getPhaseState(draft?.locked_state);
        if (regenerate_media && !onV2 && isRepeatRedraw(phaseState.last_redraw, {
          adIndex: resolvedIndex,
          direction: image_direction,
          overlayMode: overlay_mode,
          overlayText: overlay_text,
          reference: use_reference,
        })) {
          return JSON.stringify({
            error: "same_brief_as_last_redraw",
            hint:
              "You already redrew this ad on exactly this brief and they came back, so running it "
              + "again would spend their credits to land in the same place. Nothing was generated. "
              + "Call ask_redraw_options and ask what they want DIFFERENT this time. If they say "
              + "they just want another take on the same idea, pass their words as image_direction "
              + "so it reads as their choice.",
          });
        }

        console.log("[creativePhase:tool] propose_ad_regeneration", {
          plan_id: planId, ad_index: resolvedIndex, fields: copyFields, media: !!regenerate_media,
          reference: use_reference || null,
        });

        // Progress checklist while the slow half runs. Image generation is
        // 60-120s of one opaque tool step; without it the user watches a frozen
        // phrase and can't tell a slow model from a hung turn.
        const steps = [];
        if (regenerate_media) steps.push(ownAdUrl ? "Putting your ad in" : "Redrawing the ad");
        if (copyFields.length > 0) steps.push("Rewriting the copy");
        const progress = startImageProgress(ctx, [...steps, "Putting the changes up for review"]);

        // Copy and picture are independent, so run them together rather than
        // making the user wait for the sum.
        const [copyResult, mediaResult] = onV2
          ? await regenerateV2({
            supabase, userId, plan: auth.plan, box, creatives, ctx, fields: copyFields, redrawPicture: regenerate_media,
            ownerAsked: [owner_said, image_direction].filter((t) => t && t.trim()).join(" ") || null,
            overlayMode: overlay_mode || "keep", overlayText: overlay_text || null, newAngle: Boolean(new_angle),
            referenceUrl, replicateExactly: use_reference === "exact", ownAdUrl, carousel, cardNumber: card_number || null,
          }).then((r) => [r.copyResult, r.mediaResult]).catch((err) => [copyFields.length ? { error: err?.message || "copy_regen_failed" } : null, regenerate_media ? { error: "media_regen_threw", message: err?.message || "Couldn't redraw that ad." } : null])
          : await Promise.all([
          // Copy is the same on every format, so it is always the one writer's (regenerateV2).
          copyFields.length > 0
            ? regenerateV2({ supabase, userId, plan: auth.plan, box, creatives, ctx, fields: copyFields, ownerAsked: owner_said || null })
              .then((r) => r.copyResult)
              .catch((err) => ({ error: err?.message || "copy_regen_failed" }))
            : Promise.resolve(null),
          regenerate_media
            ? regenerateAdMedia({
                supabase, userId, planId, plan: auth.plan, box, ctx,
                overlayMode: overlay_mode || "keep",
                overlayText: overlay_text || null,
                imageDirection: image_direction || null,
                referenceUrl,
                replicateExactly: use_reference === "exact",
              })
                .catch((err) => ({ error: "media_regen_threw", message: err?.message || "Couldn't redraw that ad." }))
            : Promise.resolve(null),
        ]);

        // Both halves failed (or the only one asked for did) — say so plainly and
        // leave the ad untouched. No card for a proposal with nothing in it.
        const copyFailed = copyFields.length > 0 && (!copyResult || copyResult.error);
        const mediaFailed = regenerate_media && (!mediaResult || mediaResult.error);
        if ((copyFields.length === 0 || copyFailed) && (!regenerate_media || mediaFailed)) {
          progress.clear();
          return JSON.stringify({
            error: "regeneration_failed",
            reason: mediaResult?.message || mediaResult?.error || copyResult?.error || "unknown",
            suggestion: "Tell the user nothing changed on the ad, and why, in one line.",
          });
        }
        progress.advance(steps.length);

        // Every requested copy field gets a row, including ones that came back
        // identical — buildCopyChange flags those rather than dropping them, so
        // the card can't quietly come up short of what the user ticked.
        const changes = copyFields.map((field) =>
          buildCopyChange(box, field, copyResult?.values?.[field]),
        );

        if (mediaResult && !mediaResult.error) {
          const media = await buildMediaChange(supabase, userId, box, mediaResult);
          if (media) changes.push(media);
        }

        const unchanged = changes.filter((c) => c.unchanged).map((c) => c.field);
        const realChanges = changes.length - unchanged.length;

        // Remember the brief that just ran, so coming back for another go on the
        // same one is caught above instead of quietly billed. Written on success
        // only — a redraw that failed left them with the picture they already had,
        // and re-running the brief is then a legitimate retry.
        if (regenerate_media && !mediaFailed) {
          await supabase
            .from("creative_cohort_drafts")
            .update({ locked_state: setPhaseState(draft?.locked_state, { last_redraw: fingerprint }) })
            .eq("plan_id", planId)
            .eq("user_id", userId);
        }

        // "Keep the words" on an ad with NO record of its own words is silently a
        // wordless redraw. Every ad built before the box started storing its
        // overlay is in exactly this state, so this is not an edge case — and the
        // model, having asked for "keep", will otherwise report that the headline
        // carried over while looking at a clean picture.
        const wordsLost =
          regenerate_media
          && !mediaFailed
          && (overlay_mode || "keep") === "keep"
          && !mediaResult?.words_carried
          && mediaResult?.mediaType === "image"
          && !mediaResult?.own_ad;

        progress.finish();
        return JSON.stringify({
          ok: true,
          // What the model is allowed to claim. Without these it narrated "all
          // four are ready" over a card that had three rows — the tool has to
          // hand back the shortfall, not just the successes.
          proposed_count: realChanges,
          unchanged_parts: unchanged.length > 0 ? unchanged : undefined,
          copy_failed: copyFailed || undefined,
          media_failed: mediaFailed ? (mediaResult?.message || true) : undefined,
          words_on_new_image: regenerate_media && !mediaFailed
            ? (mediaResult?.words_carried || null)
            : undefined,
          words_lost: wordsLost || undefined,
          // ⚠️ WHAT THE GENERATOR ACTUALLY GOT. Everything the model is allowed to
          // say about the reference comes from here, never from what it asked for.
          // Dogfooded 2026-08-17: a reference dragged into a NomoHaus redraw never
          // reached the generator and Blot still answered "matched to your
          // reference's layout" — the ad it produced had nothing of it.
          reference_used: regenerate_media && !mediaFailed
            ? (mediaResult?.reference_used || false)
            : undefined,
          reference_fidelity: mediaResult?.reference_fidelity || undefined,
          still_off: mediaResult?.still_off?.length ? mediaResult.still_off : undefined,
          suggestion:
            [
              mediaResult?.still_off?.length
                ? "The new picture still has what still_off lists after its redraws. Tell the owner in one short plain line what looks off on it, and that a redraw can fix it."
                : null,
              regenerate_media && !mediaFailed && !mediaResult?.reference_used
                ? "This redraw used NO reference ad. Do not say you matched, copied, or followed a reference, a layout they shared, or an ad they dragged in — none reached the generator. Describe only what you actually asked for."
                : null,
              // A carousel's headlines ride in each card, never burned into the
              // picture, so "keep the words" cannot mean on the image here. Left
              // unsaid, the same sentence that lied about the reference lies about
              // the words: the format simply has nowhere to put them.
              regenerate_media && !mediaFailed && mediaResult?.mediaType === "carousel"
                ? (mediaResult.card_redrawn
                  ? `This is a CAROUSEL and only card ${mediaResult.card_redrawn} was redrawn, on the look of the others, which are as they were. Say so in one line.`
                  : "This is a CAROUSEL, written and drawn again as a set: each card has its own picture, words and headline, card 1 set the look. Say what the swipe now argues in one line, not card by card.")
                : null,
              unchanged.length > 0
                ? `Name ONLY the parts that actually changed. ${unchanged.join(", ")} came back the same as what's on the ad — say that plainly in the same breath and mention they can hit the redraft button on that row for another take. Never imply a part changed when it didn't.`
                : null,
              wordsLost
                ? "The new picture came back with NO text on it, because this ad's picture had no words to keep. Do NOT tell the user the words carried over — they didn't. Say what you see in one plain clause (\"this one came out clean\") and ask what they want it to say. If YOU quoted this ad's line earlier in this conversation, offer THAT line back, exactly as you quoted it. Otherwise offer nothing and just ask — never put forward the ad's headline or its primary text as though it were what the picture said, and never state a line as the ad's 'current' one unless you read it off the image. Say NOTHING about what is or isn't saved, stored, or on file — that's plumbing, and to a user it reads as a bug in something they pay for. When they answer, call again with overlay_mode 'new' and overlay_text set."
                : null,
            ].filter(Boolean).join(" ") || undefined,
          pending_action: {
            action: "propose_ad_regeneration",
            payload: {
              plan_id: planId,
              ad_index: resolvedIndex,
              changes,
            },
          },
        });
      } catch (err) {
        clearImageProgress(ctx);
        console.error("[creativePhase:tool] propose_ad_regeneration failed", { plan_id: planId, err: err?.message });
        return JSON.stringify({ error: err?.message || "propose_ad_regeneration_failed" });
      }
    },
  });
}

