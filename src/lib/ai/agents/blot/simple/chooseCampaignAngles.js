/**
 * choose_campaign_angles (owner call 2026-10-28): the campaign's angles are talked through in chat,
 * the way One Blot does it, and this records the ones the owner chose. It writes one finished ad
 * per angle with the one writer (campaign copy included), saves them as the angles and concepts the
 * build reads, and puts the pictures question under Blot's line: discuss them, or Blot makes them.
 *
 * ⚠️ THE ADS ARE WRITTEN BEFORE ANYTHING IS SAVED. The phase moves on the records, so saving the
 * angles first and failing on the ads would strand the campaign between steps.
 */
import { tool } from "ai";
import { z } from "zod";
import { persistAngleOptions, markAnglesChosen } from "@/lib/ads/campaignFlow/angles/anglePickRecord";
import { persistConcepts, markConceptsChosen, numberConcepts, readConceptsRecord } from "@/lib/ads/campaignFlow/concepts/conceptsRecord";
import { persistImagesAsked } from "@/lib/ads/campaignFlow/images/imagesRecord";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { readOwnAdsRecord, unplacedShared } from "@/lib/ads/campaignFlow/ownAds/ownAdsRecord";
import { readOfferRecord, offerText } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { adsToWrite } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { renderImagesDocument } from "@/lib/ads/campaignFlow/prompt/renderImagesDocument";
import { ideaToConcept } from "@/lib/ads/creative/v2/ideasToMenu";
import { startImageProgress } from "../imageTools/imageProgress";
import { writeAdsForTool, withNotes } from "./writeAdsForTool";
import { ownerTyped, withCurrentUserMessage } from "./ownerQuote";
import { theirPicture } from "./theirPicture";
import { describedPicture } from "@/lib/ads/creative/v3/describedAd";
import { withOwnerPicture } from "@/lib/ads/creative/v2/ownerPicture";
import { meterFor } from "@/lib/billing/credits";
import { ANGLE_FIELD, ANGLE_NAME } from "../oneBlot/oneBlot";

const angleSchema = z.object({
  name: z.string().max(60).describe(ANGLE_NAME),
  angle: z.string().max(2000).describe(ANGLE_FIELD),
  words: z.string().max(500).optional().describe("Exact words for the ad, ONLY when you and the owner settled them."),
  picture: z.string().max(2000).optional().describe("What the owner said the picture shows, copied from their message in their own words. Only when they described the picture; an idea or words alone leave the picture to you, so leave this out."),
  their_own: z.boolean().optional().describe("True when the angle is the owner's own idea."),
});

const io = (ctx) => ({ supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation });
const fail = (error) => JSON.stringify({ recorded: false, error });

/** The chosen angles as a settled pick, in memory, for the writer's brief. Pure. */
export const pickOf = (options) => ({ current: 1, versions: [{ n: 1, options }], chosen: options, chosen_version: 1, chosen_at: new Date().toISOString() });

/** The first ad per angle, renumbered: the writer may write two. Pure. */
export const onePerAngle = (concepts) => concepts.filter((c, i) => concepts.findIndex((x) => x.angle_index === c.angle_index) === i).map((c, i) => ({ ...c, id: String(i + 1) }));

export function createChooseCampaignAnglesTool(ctx) {
  return tool({
    description: "Record the angles the owner chose for this campaign (or the ones you picked when they told you to) and write one ad for each. "
      + "Call it once, with every chosen angle as you discussed it. Returns what was recorded, or too_many with what the budget runs.",
    inputSchema: z.object({
      angles: z.array(angleSchema).min(1).max(12),
      blot_picked: z.boolean().describe("True when the owner told you to pick."),
    }),
    execute: async ({ angles, blot_picked: blotPicked }) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) return fail("No product is in focus for this campaign.");
      const research = readResearch(ctx.conversation, { productId });
      const { runs } = adsToWrite({ ownAds: readOwnAdsRecord(ctx.conversation, { productId }), research });
      if (angles.length > runs) {
        return JSON.stringify({ recorded: false, too_many: true, budget_runs: runs, do_this_next: `Their budget runs ${runs} ads well and they chose ${angles.length}. Tell them in one line and ask which to drop. Record nothing until they answer.` });
      }
      const typed = ownerTyped(withCurrentUserMessage(ctx.history, ctx.userMessage)) || "";
      // ⚠️ A PICTURE THEY DESCRIBED IS THEIR AD (2026-11-20): only their own words count as theirs
      // (theirPicture), and those are written by the described-ad writer, beside the set's writer.
      const pictures = angles.map((a) => theirPicture(a.picture, typed));
      const options = angles.map((a, i) => ({ label: a.name.trim(), argument: a.angle.trim(), buyer_reason: null, angle_strategy: null, awareness: null, words: a.words?.trim() || null, picture: pictures[i], ...(a.their_own && { from_owner: true }) }));
      const labels = options.map((o) => o.label);
      const drawnFor = pictures.map((p, i) => (p ? describedPicture({ research, description: p, hook: options[i].words, meter: meterFor(ctx, "creative") }).catch(() => null) : null));
      const facts = { offer: offerText(readOfferRecord(ctx.conversation, { productId })), typed };
      const numbered = (o) => numberConcepts((o.ads || []).map((ad) => ({ angle: ad.argument, ...ideaToConcept(ad) })), labels);
      const progress = startImageProgress(ctx, [angles.length === 1 ? "Writing your ad" : `Writing your ${angles.length} ads`]);
      try {
        const input = await writeAdsForTool(ctx, {
          kind: "typed", research, productId, anglePick: pickOf(options), onePerAngle: true,
          check: (o) => { const n = numbered(o); return n.unknown ? [`Use the angles' names word for word as each ad's argument: ${labels.map((l) => `"${l}"`).join(", ")}.`] : checkV2Concepts(n.concepts, research, facts); },
        });
        const { concepts: all, unknown } = numbered(input);
        if (unknown) { progress.clear(); return fail("The ads came back under the wrong angles. Try once more."); }
        const drawn = await Promise.all(drawnFor);
        // Their picture over the set writer's, copy kept; a failed described write keeps the set's ad.
        const concepts = onePerAngle(all).map((c) => (drawn[c.angle_index] ? withOwnerPicture(c, pictures[c.angle_index], drawn[c.angle_index]) : c));
        const missing = labels.filter((_, i) => !concepts.some((c) => c.angle_index === i));
        if (missing.length) { progress.clear(); return fail(`No ad came back for: ${missing.join(", ")}. Try once more.`); }
        const chosenBy = blotPicked ? "blot" : "owner";
        const ownerSaid = typed.slice(-600) || null;
        await persistAngleOptions({ ...io(ctx), productId, options });
        await markAnglesChosen({ ...io(ctx), chosen: options, chosenBy, ownerSaid });
        await persistConcepts({ ...io(ctx), productId, concepts });
        const saved = await markConceptsChosen({ ...io(ctx), chosen: concepts, chosenBy, ownerSaid });
        if (!saved?.persisted) { progress.clear(); return fail("Couldn't save the ads. Try again in a moment."); }
        await persistImagesAsked({ ...io(ctx), productId, concepts });
        // Printed in code under Blot's line (runBlot), so the two ways on are always the same buttons.
        ctx.stepDocument = renderImagesDocument({ concepts: readConceptsRecord(ctx.conversation, { productId }), sharedCount: unplacedShared(research, readOwnAdsRecord(ctx.conversation, { productId })).length });
        progress.finish();
        // ⚠️ THE ANGLES AS DESCRIBED, NOT ONLY THEIR NAMES (dogfood 2026-10-31). Handed the short names
        // alone, a set Blot picked itself came back as "Get Your Evenings Back", not who it targets.
        const next = blotPicked
          ? "Say what you picked, one bullet per angle, each opening with a bold line of who it targets and what they get (its angle, never its name), then why. Ask nothing: the ads and the question about their pictures print under your reply."
          : "Write one short line, your own take on the set. Do not list the ads or ask anything: the ads and the question about their pictures print under your line.";
        return JSON.stringify(withNotes({ recorded: true, ads: options.map((o) => ({ name: o.label, angle: o.argument })), do_this_next: next }, input.leftover || []));
      } catch (err) {
        progress.clear();
        return fail(err?.message || "Couldn't write the ads. Try again in a moment.");
      }
    },
  });
}
