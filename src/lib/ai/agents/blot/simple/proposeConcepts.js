/**
 * propose_concepts / record_concept_choice — one idea per ad, chosen before any copy is written.
 *
 * Blot writes two or three short concepts under each angle the owner kept; the owner keeps
 * the ones to run. Ids are assigned here (see numberConcepts), so "2" means the same thing
 * to everyone. The message is assembled from the record (renderConceptsDocument), so the
 * tool result tells the model only that it worked.
 */
import { tool } from "ai";
import { conceptsInputSchema, conceptChoiceInputSchema } from "@/lib/ads/campaignFlow/concepts/conceptsSchema";
import {
  persistConcepts, markConceptsChosen, readConceptsRecord, currentConcepts, numberConcepts,
} from "@/lib/ads/campaignFlow/concepts/conceptsRecord";
import { readAnglePickRecord, chosenAngles } from "@/lib/ads/campaignFlow/angles/anglePickRecord";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { readOfferRecord, offerText } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { checkHooks, checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { adsRequestSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { writeAdsForTool, withNotes } from "./writeAdsForTool";
import { ideaToConcept } from "@/lib/ads/creative/v2/ideasToMenu";
import { creativeV2On } from "@/lib/ads/creative/v2/flag";
import { checkConceptSpread } from "@/lib/ads/campaignFlow/angles/conceptSpread";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";
import { ownerTyped } from "./ownerQuote";
import { notSaved } from "./proposeAngleOptions";

const io = (ctx) => ({ supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation });
const refuse = (why) => JSON.stringify({ recorded: false, fix_these: [why] });

export function createProposeConceptsTool(ctx) {
  const v2 = creativeV2On(ctx.userId);
  return tool({
    description: v2
      ? "Write one or two finished ads for each angle the owner chose and put them up. The tool writes every ad itself; you pass only "
        + "what you heard and what the owner asked for. Call it again when they want different ones. Returns what was recorded, or fix_these."
      : "Put up two or three concepts for each angle the owner chose: the line the ad opens on and how it makes the case. "
      + "Call it again with a new set when they want different ones. Returns what was recorded, or fix_these.",
    inputSchema: v2 ? adsRequestSchema : conceptsInputSchema,
    execute: async (request) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) return refuse("No product is in focus for this campaign.");
      const anglePick = readAnglePickRecord(ctx.conversation, { productId });
      const angles = chosenAngles(anglePick).map((a) => a.label);
      if (!angles.length) return refuse("No angles are chosen yet. Record the owner's choice with record_angle_choice first.");

      const facts = { offer: offerText(readOfferRecord(ctx.conversation, { productId })), typed: ownerTyped(ctx.history) };
      const research = readResearch(ctx.conversation, { productId });
      const toConcepts = (input) => (v2 ? (input.ads || []).map((ad) => ({ angle: ad.argument, ...ideaToConcept(ad) })) : input.concepts);
      // Facts only on v2, as at the menu (checkV2Concepts says why).
      const faultsOf = (numbered) => (v2
        ? checkV2Concepts(numbered, research, facts)
        : [...checkHooks(numbered, research, facts), ...checkConceptSpread(numbered)]);
      // On v2 the chat asks and writeAdIdeas writes (see writeAdsForTool).
      const input = v2
        ? await writeAdsForTool(ctx, {
          kind: "typed", request, research, productId, anglePick,
          check: (o) => { const n = numberConcepts(toConcepts(o), angles); return n.unknown ? [`Use the chosen angles' labels word for word as each ad's argument: ${angles.map((a) => `"${a}"`).join(", ")}.`] : faultsOf(n.concepts); },
        })
        : request;
      const { heard, change_summary: changeSummary } = input;

      const { concepts: numbered, unknown } = numberConcepts(toConcepts(input), angles);
      if (unknown) return refuse(`These are not angles the owner chose: ${unknown.map((a) => `"${a}"`).join(", ")}. Use their labels word for word: ${angles.map((a) => `"${a}"`).join(", ")}.`);
      const bare = angles.filter((_, i) => !numbered.some((c) => c.angle_index === i));
      if (bare.length) return refuse(`Every chosen angle needs concepts. None for: ${bare.map((a) => `"${a}"`).join(", ")}.`);

      const fixThese = faultsOf(numbered);
      if (fixThese.length) await recordCheckRejection({ ...io(ctx), tool: "propose_concepts", errors: fixThese });
      if (fixThese.length && !v2) return JSON.stringify({ recorded: false, fix_these: fixThese });

      const saved = await persistConcepts({ ...io(ctx), productId, concepts: numbered, heard, changeSummary });
      if (!saved?.persisted) return notSaved("concepts", saved);
      return JSON.stringify(withNotes({ recorded: true, concept_count: numbered.length, say_nothing_more: true }, v2 ? [...fixThese, ...(input.leftover || [])] : []));
    },
  });
}

export function createRecordConceptChoiceTool(ctx) {
  return tool({
    description:
      "Record which concepts the owner chose, by id (1, 2), and any concept of their own. Only once they have actually "
      + "picked; a question or a request for different ones is answered instead. Returns what was recorded, or fix_these.",
    inputSchema: conceptChoiceInputSchema,
    execute: async ({ chosen_ids: chosenIds = [], their_own: theirOwn = [], owner_said: ownerSaid }) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) return refuse("No product is in focus for this campaign.");
      const concepts = currentConcepts(readConceptsRecord(ctx.conversation, { productId }))?.concepts || [];
      if (!concepts.length) return refuse("No concepts are up yet, so there is nothing to choose from.");

      const byId = new Map(concepts.map((c) => [c.id, c]));
      const missing = chosenIds.filter((id) => !byId.has(String(id).trim().toLowerCase()));
      if (missing.length) return refuse(`These are not concepts you put up: ${missing.join(", ")}. Use ids from: ${[...byId.keys()].join(", ")}.`);

      // An owner's own concept still executes one of the chosen angles: that is what the
      // results are read by. One that fits none of them is filed by Blot, not dropped.
      const angleOf = (angle) => concepts.find((c) => c.angle.trim().toLowerCase() === String(angle || "").trim().toLowerCase());
      const stray = theirOwn.filter((c) => !angleOf(c.angle));
      if (stray.length) {
        const labels = [...new Set(concepts.map((c) => `"${c.angle}"`))].join(", ");
        return refuse(`Put each of their own concepts under the chosen angle it argues, by its label word for word: ${labels}. Not placed: ${stray.map((c) => `"${c.hook}"`).join(", ")}.`);
      }
      const chosen = [
        ...chosenIds.map((id) => byId.get(String(id).trim().toLowerCase())),
        ...theirOwn.map((c, i) => ({ ...c, angle: angleOf(c.angle).angle, id: `o${i + 1}`, angle_index: angleOf(c.angle).angle_index, from_owner: true })),
      ];
      if (!chosen.length) return refuse("Name at least one concept: an id from the list, or their own as their_own.");

      const saved = await markConceptsChosen({ ...io(ctx), chosen, chosenBy: "owner", ownerSaid });
      if (!saved?.persisted) return notSaved("choice", saved);
      return JSON.stringify({ recorded: true, chosen: chosen.map((c) => c.id), say_nothing_more: true });
    },
  });
}
