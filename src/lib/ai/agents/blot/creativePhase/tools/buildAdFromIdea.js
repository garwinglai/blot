/**
 * make_ads with action draft_ad: build one of a campaign draft's ads from the angle Blot and the owner settled
 * in chat (or Blot's own, on "you pick": one angle engine, owner call 2026-10-30, the chat comes up
 * with every angle). The ad writer writes it into the ad, and the same background build the campaign
 * uses draws it on the v2 road: the ad shows its loading state, the page its generating panel, and
 * editing pauses until it lands (owner call 2026-10-02).
 *
 * ⚠️ STRAIGHT INTO THE DRAFT, NO APPROVAL CARD (owner call 2026-10-02): it is a draft, nothing is
 * live, and the owner chose the idea. Regenerate or delete changes it.
 *
 * ⚠️ THEIR ANSWER TO THE QUICK QUESTION (owner call 2026-10-03, adAsk.js) can be an image: one to
 * build from (the ad is written from its read and drawn with it) or their own finished ad (it runs
 * as it is, and the writer writes the rest of the ad around it).
 */
import { tool } from "ai";
import { z } from "zod";
import { withIdea } from "@/lib/ads/creative/v2/ideaToBox";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { writeChatIdeas } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { startImageProgress } from "@/lib/ai/agents/blot/imageTools/imageProgress";
import { writerAsk } from "@/lib/ai/agents/blot/imageTools/generateAd";
import { ANGLE_FIELD, ANGLE_NAME } from "@/lib/ai/agents/blot/oneBlot/oneBlot";
import { planProduct } from "../generation/writeOpenBoxes";
import { loadDraftAdScope, NO_OPEN_AD } from "./draftAdScope";
import { updateDraft } from "./sharedHelpers";
import { startGeneration } from "./startGeneration";
import { readBoxReference } from "../generation/boxReference";
import { resolveImageByName } from "@/lib/ai/shared/imageManifest";
import { meterFor } from "@/lib/billing/credits";
import { isButtonBuild, ASK_FIRST } from "./buttonRequests";
import { CAROUSEL_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";

const NO_ANGLE = "Pass the angle: the one you and the owner settled for this ad, as you discussed it. On 'you pick', pass the one you would bet on, a different bet from the campaign's other ads.";

export function createBuildAdFromIdeaTool(ctx) {
  return tool({
    description:
      "Build one ad on the campaign draft from their answer to the quick question (redo_ad with action ask): what they said "
      + "(owner_said), an image to build from (reference_image_name), their own finished ad (own_ad_image_name), or "
      + "or 'you pick'. Pass the angle you and the owner settled (on 'you pick', the one you would bet on), unless the ad is their own "
      + "finished ad, a copy of a reference, or another take on one of the campaign's ads. "
      + "It writes the ad and builds it in the editor, where it fills in on its own. It does not ask again. "
      // Live carousel 2026-10-05: Blot told the owner five card jobs before the call; the writer wrote four.
      + "Say nothing about what the ad, its picture or its cards will be before you call it: the ad writer decides that, and you report what it wrote.",
    inputSchema: z.object({
      angle: z.string().max(600).optional().describe(`${ANGLE_FIELD} A different bet from the campaign's other ads.`),
      name: z.string().max(60).optional().describe(`With angle: ${ANGLE_NAME}`),
      picture: z.string().max(600).optional().describe("Anything you and the owner agreed about the picture, with any agreed line for the image in quotes. Leave off and the writer designs it."),
      ad_index: z.number().int().min(0).optional().describe("The ad to build (0-based). Defaults to the ad open in the editor, else the first not yet built."),
      owner_said: z.string().max(400).optional().describe("What they said about this ad, quoted."),
      reference_image_name: z.string().optional().describe("An image they dropped in to build this ad from, by its name in the list of images they shared."),
      reference_mode: z.enum(["exact", "inspired"]).optional().describe("'exact' when they want that ad copied with their words and product; 'inspired' (the default) keeps its structure and feel."),
      own_ad_image_name: z.string().optional().describe("Their own finished ad, by its name in the list of images they shared, to run as this ad's picture as it is."),
      new_take_on_ad: z.number().int().min(1).optional().describe("When they want another take on one of the campaign's ads ('like Ad 2 but different', a second hook for an angle it has): that ad's number. The new ad keeps its argument with new words and a new picture."),
      // Campaign drafts only, while the switch is on (owner call 2026-10-03).
      ...(CAROUSEL_ADS_ENABLED && { carousel: z.boolean().optional().describe("True when they want this ad as a carousel of square cards, or it argues in steps a swipe shows best. It is written and drawn card by card.") }),
    }),
    execute: async ({ angle, name, picture, ad_index, owner_said, reference_image_name, reference_mode, own_ad_image_name, new_take_on_ad, carousel = false }) => {
      const chosen = String(angle || "").trim();
      // "Ask Blot to build it" is never their answer: what the ad should be is asked first.
      if (isButtonBuild(ctx?.userMessage) && !chosen && !reference_image_name && !own_ad_image_name) return ASK_FIRST(false);
      const draft = await loadDraftAdScope(ctx, { adIndex: Number.isInteger(ad_index) ? ad_index : null });
      if (!draft) return JSON.stringify({ error: "no_draft_in_scope", hint: "There's no campaign draft here. Outside a campaign, use make_ads." });
      if (draft.error) return JSON.stringify({ error: draft.error });
      if (draft.adIndex == null) return NO_OPEN_AD;

      const named = (name) => (name ? resolveImageByName(ctx?.imageManifest || [], name)?.url || null : null);
      const referenceUrl = named(reference_image_name);
      const ownAdUrl = named(own_ad_image_name);
      if ((reference_image_name && !referenceUrl) || (own_ad_image_name && !ownAdUrl)) {
        return JSON.stringify({ error: "image_not_found", images_available: (ctx?.imageManifest || []).map((e) => e.name), hint: "Use one of images_available, or ask them to drop the image in again." });
      }
      const exact = reference_mode === "exact";
      const provided = ownAdUrl ? { url: ownAdUrl, use: "drop_in", ad_ready: true } : referenceUrl ? { url: referenceUrl, use: exact ? "replicate" : "like_this" } : null;
      // Another take on one of the campaign's ads: its argument, new words and a new picture.
      const takeOn = Number.isInteger(new_take_on_ad) ? draft.creatives.find((c) => c?.ad_index === new_take_on_ad - 1 && c.angle?.label) || null : null;
      if (Number.isInteger(new_take_on_ad) && !takeOn) return JSON.stringify({ error: "no_such_ad", hint: `Ad ${new_take_on_ad} has no angle yet. Ask which ad they mean.` });
      // Every ad already arguing that angle: set aside from the repeat check, its words and picture held apart.
      const sameAngle = takeOn ? draft.creatives.filter((c) => c?.angle?.label && c.angle.label.trim().toLowerCase() === takeOn.angle.label.trim().toLowerCase()) : [];
      const take = takeOn && `A new take on Ad ${new_take_on_ad}, which argues "${takeOn.angle.label}": keep that argument, with new words on the image and a new picture.`;
      // The angle is Blot's to decide with the owner; the writer never picks one here.
      if (!chosen && !takeOn && !referenceUrl && !ownAdUrl) return JSON.stringify({ error: "needs_angle", hint: NO_ANGLE });
      const said = [owner_said, take, ownAdUrl && "The picture is their own finished ad, used as it is."].filter(Boolean).join(" ");
      // An ad the owner set to Carousel in the editor's Format is one, whatever the model passed.
      const setAsCarousel = draft.creatives.find((c) => c?.ad_index === draft.adIndex)?.media_type === "carousel";
      const asCarousel = CAROUSEL_ADS_ENABLED && (carousel || setAsCarousel) && !ownAdUrl;
      const progress = startImageProgress(ctx, ["Writing the ad"]);
      try {
        const reference = referenceUrl ? await readBoxReference({ url: referenceUrl, mode: exact ? "exact" : "like" }, { meter: meterFor(ctx, "creative") }) : null;
        const { ideas, checkThese = [] } = await writeChatIdeas(ctx, {
          product: planProduct(draft.plan), kind: "chat", count: 1, angles: chosen ? [chosen] : null, ownerSaid: writerAsk(said, picture) || null,
          // The ad it is a new take on is left out of the "already made" list, so its argument is not
          // sent back as a repeat; its own words and picture are held apart instead (sameTake).
          alreadyMade: otherAdLines(draft.creatives.filter((c) => !sameAngle.includes(c)), draft.adIndex), reference, carousel: asCarousel,
          newTakeOf: sameAngle.length ? sameAngle.map((c) => ({ words: c.angle.hook || "", picture: c.angle.design?.picture || "" })) : null,
        });
        // The ad is named by its short name, not the writer's sentence (ANGLE_NAME).
        const idea = ideas?.[0] && name?.trim() ? { ...ideas[0], argument: name.trim() } : ideas?.[0];
        if (!idea) { progress.clear(); return JSON.stringify({ error: "Couldn't write the ad.", suggestion: "Try again in a moment." }); }
        const written = await updateDraft(ctx.supabase, ctx.userId, draft.planId, (creatives) => ({
          creatives: creatives.map((c) => (c?.ad_index === draft.adIndex ? { ...withIdea(c, idea), ...(provided && { provided_image: provided }) } : c)),
        }));
        await startGeneration(ctx.supabase, ctx.userId, draft.planId, { creatives: written || draft.creatives, only: [draft.adIndex] });
        progress.finish();
        return JSON.stringify({
          ok: true, building: `Ad ${draft.adIndex + 1}`, argues: idea.argument, on_the_image: idea.on_image_words || null,
          ...(idea.cards?.length && { carousel_cards: idea.cards.map((c, i) => `${i + 1}. ${c.job}`) }),
          ...(checkThese.length && { check_these: checkThese, check_note: "These were still flagged after a rewrite. Tell the owner plainly which line to look at before it runs." }),
          do_this_next: `Say in one short line that you're building Ad ${draft.adIndex + 1} and what it argues${idea.cards?.length ? `, as a carousel of ${idea.cards.length} cards (carousel_cards is what each does; describe no other)` : ""}. It fills in on the left by itself, and editing pauses until it lands. Do not describe the picture as done.`,
        });
      } catch (err) {
        progress.clear();
        return JSON.stringify({ error: err?.message || "build_ad_from_idea_failed" });
      }
    },
  });
}
