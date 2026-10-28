/**
 * propose_angle_options / record_angle_choice — the arguments, agreed before any ad exists.
 *
 * ⚠️ THE CHEAP HALF OF A STEP THAT WAS DOING BOTH HALVES AT ONCE. `propose_ad_angles`
 * decides the argument, writes the copy and art-directs every picture in one call, so a
 * set the owner would have rejected on the argument alone still costs a cohort copy pass
 * and one art-direction call per ad — and if the server rejects it, all of that runs again.
 * Measured 2026-09-23: 115 seconds inside one tool call, three separate drafts of the same
 * ad, six and a half minutes on the turn.
 *
 * Here nothing is drafted. Blot puts up arguments, the owner keeps the ones they want, and
 * only then does the expensive step run — against a list that has already been agreed.
 *
 * ⚠️ ONE CHECK, DELIBERATELY. Owner call 2026-09-23 after the run above: the flow is
 * over-gated, and a step whose whole purpose is "show me options" must not be the place
 * that grows another eleven of them. The only thing checked is that the options are
 * actually different from one another, because a list of five arguments that are all
 * `pain` is one argument written five ways, and then there was no choice to make. Everything
 * else — the wording, the order, whether an argument is any good — is what the owner is
 * being shown the list to judge.
 */
import { menuTake } from "./menuTake";
import { tool } from "ai";
import { z } from "zod";
import {
  angleOptionsInputSchema, angleChoiceInputSchema, moreConceptsInputSchema, MIN_ANGLE_OPTIONS, MORE_CONCEPTS,
} from "@/lib/ads/campaignFlow/angles/anglePickSchema";
import { adsRequestSchema, moreAdsRequestSchema, MORE_IDEAS } from "@/lib/ads/creative/v2/ideaSchema";
import { writeAdsForTool, withNotes } from "./writeAdsForTool";
import { ideasToOptions, ideasToAdditions } from "@/lib/ads/creative/v2/ideasToMenu";
import { creativeV2On } from "@/lib/ads/creative/v2/flag";
import { checkConceptSpread, checkRepeatedLines } from "@/lib/ads/campaignFlow/angles/conceptSpread";
import { readConceptsRecord } from "@/lib/ads/campaignFlow/concepts/conceptsRecord";
import { readOwnAdsRecord } from "@/lib/ads/campaignFlow/ownAds/ownAdsRecord";
import { creativePlan } from "@/lib/ads/campaignFlow/ownAds/creativePlan";
import {
  persistAngleOptions, markAnglesChosen, readAnglePickRecord, currentAngleOptions, optionsByLabel,
} from "@/lib/ads/campaignFlow/angles/anglePickRecord";
import { persistConcepts } from "@/lib/ads/campaignFlow/concepts/conceptsRecord";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { readOfferRecord, offerText } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { checkHooks, checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";
import { angleCount, adCount, menuConcepts, defaultPicks, conceptsOnMenu, appendToMenu } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { ownerTyped } from "./ownerQuote";

const norm = (v) => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Can the owner tell these apart? They pick by the label, so two identical ones cannot be
 * answered. That is the only thing checked.
 *
 * ⚠️ NOT WHETHER THEY ARGUE DIFFERENT MOTIVATIONS, AND IT USED TO. Refusing any two options
 * that shared a tag from ANGLE_STRATEGIES turned the menu into a walk down that list: nine
 * menus for one product opened time_saving, cost_value, pain in the same order seven times.
 * Which ideas are worth putting up is Blot's call; the tag is only how results are read.
 */
export function checkAngleOptions(options) {
  const errors = [];
  const seenLabels = new Set();
  (options || []).forEach((option, i) => {
    const label = norm(option?.label);
    if (label && seenLabels.has(label)) {
      errors.push(`Option ${i + 1} repeats an earlier option's wording. The owner picks by the label, so no two can read the same.`);
    }
    seenLabels.add(label);
  });
  return errors;
}

/** What a tool says when its write did not land, so Blot tries again instead of describing work that is not on record. */
export function notSaved(what, saved) {
  console.error(`[campaign pick] the ${what} did not save:`, saved?.skipped || "unknown");
  return JSON.stringify({ recorded: false, fix_these: [`The ${what} did not save (${saved?.skipped || "unknown"}). Call the tool again with the same input.`] });
}

/** The hook checks for this road: v2 concepts carry their copy, so it is checked with them. */
const conceptChecks = (v2) => (v2 ? checkV2Concepts : checkHooks);

export function createProposeAngleOptionsTool(ctx) {
  const v2 = creativeV2On(ctx.userId);
  return tool({
    description: v2
      ? "Write the ads worth testing and put them to the owner so they can choose. The tool writes every ad itself from the "
        + "campaign's research; you pass only what you heard and what the owner asked for. Returns what was recorded, or fix_these."
      : `Put the angles worth testing to the owner so they can choose, ${MIN_ANGLE_OPTIONS} at least, strongest first, `
      + "each with two concepts: the line an ad opens on and how it makes the case. The owner picks concepts, and "
      + "an angle is chosen by keeping one of its concepts. No copy and no pictures, which wait for the build. "
      + "Call it again with a different set when they want to see other options. Returns what was recorded, or "
      + "fix_these when the set does not hold up.",
    inputSchema: v2 ? adsRequestSchema : angleOptionsInputSchema,
    execute: async (request) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) {
        return JSON.stringify({ recorded: false, fix_these: ["No product is in focus for this campaign."] });
      }
      const research = readResearch(ctx.conversation, { productId });
      const ownAds = readOwnAdsRecord(ctx.conversation, { productId });
      const facts = { offer: offerText(readOfferRecord(ctx.conversation, { productId })), typed: ownerTyped(ctx.history) };
      // On v2 the chat asks and writeAdIdeas writes (see writeAdsForTool), held to the same checks as below.
      const input = v2
        ? await writeAdsForTool(ctx, {
          kind: "menu", request, research, productId, ownAds,
          // An ad still at fault leaves the menu while two or more are left; else it stays, said.
          minAds: 2,
          check: (o) => [...checkAngleOptions(ideasToOptions(o.ads)), ...checkV2Concepts(menuConcepts(ideasToOptions(o.ads)), research, facts)],
        })
        : request;
      const { buyer_read: buyerRead, heard, change_summary: changeSummary } = input;
      // The v2 ads come as one flat list; the record groups them under the argument each makes.
      const options = v2 ? ideasToOptions(input.ads) : input.options;
      if (!options?.length) return JSON.stringify({ recorded: false, fix_these: ["Every ad needs its argument, in a few plain words."] });
      // v2 options are grouped by argument (ideasToOptions), so two can never share a label.
      const fixThese = v2 ? [] : checkAngleOptions(options);
      if (fixThese.length) return JSON.stringify({ recorded: false, fix_these: fixThese });

      // The concepts are numbered 1, 2, 3 in the menu's order, the same
      // ids the owner picks by, and held to the same hook checks the concepts step runs.
      const concepts = menuConcepts(options);
      const io = { supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation };
      const slots = creativePlan({ ownAds, research })?.slots || null;
      const hookFaults = [
        ...conceptChecks(v2)(concepts, research, facts),
        // Would Meta see them as different ads? See conceptSpread. On v2 that is the brief's to
        // steer, not a refusal (checkV2Concepts says why).
        ...(v2 ? [] : checkConceptSpread(concepts, defaultPicks(concepts, research, options.length, slots))),
      ];
      if (hookFaults.length) await recordCheckRejection({ ...io, tool: "propose_angle_options", errors: hookFaults });
      if (hookFaults.length && !v2) {
        return JSON.stringify({ recorded: false, fix_these: [...hookFaults, "Concepts are numbered 1, 2, 3 across the whole menu, in its order."] });
      }

      let saved;
      try {
        saved = await persistAngleOptions({
          supabase: ctx.supabase,
          userId: ctx.userId,
          conversationId: ctx.conversationId,
          conversation: ctx.conversation,
          productId,
          // The concepts live on their own record, so an option stays the argument alone.
          options: options.map(({ concepts: _concepts, ...option }) => option),
          buyerRead,
          heard,
          changeSummary,
        });
      } catch (err) {
        return JSON.stringify({ recorded: false, fix_these: [`The options could not be saved: ${err?.message || "unknown error"}`] });
      }
      // ⚠️ A SAVE THAT DID NOT LAND IS NOT A SAVE. Live 2026-09-28 (71f947e3) this returned
      // recorded: true over a write that failed, so the menu never rendered and the owner's
      // tap next turn found nothing to pick from.
      if (!saved?.persisted) return notSaved("options", saved);
      const savedConcepts = await persistConcepts({ ...io, productId, concepts });
      if (!savedConcepts?.persisted) return notSaved("concepts", savedConcepts);

      /**
       * ⚠️ THE MESSAGE IS ASSEMBLED FROM THE RECORD, so what comes back here is only what
       * the model needs to know it succeeded. Handing it the rendered list would invite it
       * to retell the list, and a retold list is one the owner picks from and the concepts
       * step never sees. See renderAngleOptionsDocument.
       */
      return JSON.stringify(withNotes({
        recorded: true,
        option_count: options.length,
        concept_count: concepts.length,
        choosing: angleCount(research, options.length),
        // On v2 Blot talks about the ads it just put up (menuTake.js); the old road stays silent.
        ...(v2 ? menuTake(input.ads) : { say_nothing_more: true }),
      }, v2 ? [...hookFaults, ...(input.leftover || [])] : []));
    },
  });
}

export function createRecordAngleChoiceTool(ctx) {
  return tool({
    description:
      "Record which of the angles the owner chose, by label, word for word as they were put up. "
      + "Only once they have actually named them — if the reply is a question or a request for different "
      + "options, answer it instead. Returns what was recorded, or fix_these when a label is not on the list.",
    inputSchema: angleChoiceInputSchema,
    execute: async ({ chosen_labels: chosenLabels = [], their_own: theirOwn = [], owner_said: ownerSaid }) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) {
        return JSON.stringify({ recorded: false, fix_these: ["No product is in focus for this campaign."] });
      }
      const record = readAnglePickRecord(ctx.conversation, { productId });
      if (!currentAngleOptions(record)) {
        return JSON.stringify({ recorded: false, fix_these: ["No angles have been put up yet, so there is nothing to choose from."] });
      }

      /**
       * A label that is not on the list is the one thing worth refusing here: it means the
       * angle about to be built is one the owner never read. Everything else about the
       * choice — how many, which ones — is theirs.
       */
      const byLabel = optionsByLabel(record);
      const chosen = [];
      const missing = [];
      for (const label of chosenLabels) {
        const option = byLabel.get(norm(label));
        if (option) chosen.push(option); else missing.push(label);
      }
      // Their own angles, in their words, run alongside any they picked from the list.
      chosen.push(...(theirOwn || []).map((own) => ({ ...own, from_owner: true })));
      if (!chosen.length && !missing.length) {
        return JSON.stringify({ recorded: false, fix_these: ["Name at least one angle: a label from the list, or their own as their_own."] });
      }
      if (missing.length) {
        return JSON.stringify({
          recorded: false,
          fix_these: [
            `These are not angles you put up: ${missing.map((m) => `"${m}"`).join(", ")}. `
            + `Use the label word for word, from: ${[...byLabel.values()].map((o) => `"${o.label}"`).join(", ")}.`,
          ],
        });
      }

      let saved;
      try {
        saved = await markAnglesChosen({
          supabase: ctx.supabase,
          userId: ctx.userId,
          conversationId: ctx.conversationId,
          conversation: ctx.conversation,
          chosen,
          chosenBy: "owner",
          ownerSaid,
        });
      } catch (err) {
        return JSON.stringify({ recorded: false, fix_these: [`The choice could not be saved: ${err?.message || "unknown error"}`] });
      }
      if (!saved?.persisted) return notSaved("choice", saved);

      // The concepts go up on this same turn, so the owner never waits a turn to see what comes next.
      return JSON.stringify({ recorded: true, chosen: chosen.map((o) => o.label), next: "Put the concepts up for these angles with propose_concepts now, in this turn." });
    },
  });
}

/**
 * add_angle_options — the picker's "Generate more": five more concepts under the ones already
 * up, spending the credits a model call costs (owner call 2026-09-29: no limit on how many
 * times). Everything already on the menu keeps its id, so the owner's checks survive.
 */
export function createAddAngleOptionsTool(ctx) {
  const v2 = creativeV2On(ctx.userId);
  return tool({
    description: v2
      ? `Write ${MORE_IDEAS} more ads onto the menu the owner is picking from, each a different bet from everything already up. The tool writes them itself. Returns what was recorded, or fix_these.`
      : `Add ${MORE_CONCEPTS} more concepts to the angle menu the owner is picking from, each one genuinely different from `
      + "everything already up. Put a concept under an angle already on the menu, or add a new angle for it in new_angles. "
      + "Returns what was recorded, or fix_these.",
    inputSchema: v2 ? moreAdsRequestSchema : moreConceptsInputSchema,
    execute: async (request) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) {
        return JSON.stringify({ recorded: false, fix_these: ["No product is in focus for this campaign."] });
      }
      const record = readAnglePickRecord(ctx.conversation, { productId });
      const version = currentAngleOptions(record);
      const conceptsRecord = readConceptsRecord(ctx.conversation, { productId });
      const upNow = conceptsOnMenu(record, conceptsRecord);
      if (!version || !upNow.length) {
        return JSON.stringify({ recorded: false, fix_these: ["No angle menu is up yet. Put one up with propose_angle_options."] });
      }
      const research = readResearch(ctx.conversation, { productId });
      const facts = { offer: offerText(readOfferRecord(ctx.conversation, { productId })), typed: ownerTyped(ctx.history) };
      const mergedFrom = (input) => {
        const { newAngles = [], concepts: newConcepts = [] } = v2
          ? ideasToAdditions(input.ads, version.options.map((o) => o.label))
          : { newAngles: input.new_angles, concepts: input.concepts };
        return appendToMenu({ options: version.options, concepts: upNow, newAngles, newConcepts });
      };
      const faultsOf = (merged) => [
        ...conceptChecks(v2)(merged.added, research, facts),
        ...checkRepeatedLines(upNow, merged.added),
        ...(v2 ? [] : checkConceptSpread(merged.concepts)),
      ];
      const input = v2
        ? await writeAdsForTool(ctx, {
          kind: "more", request, research, productId, anglePick: record, concepts: conceptsRecord,
          minAds: 1,
          check: (o) => { const m = mergedFrom(o); return m.unknown ? [] : faultsOf(m); },
        })
        : request;
      const merged = mergedFrom(input);
      if (merged.unknown) {
        const labels = merged.options?.map((o) => `"${o.label}"`) || version.options.map((o) => `"${o.label}"`);
        return JSON.stringify({ recorded: false, fix_these: [`These angles are neither on the menu nor in new_angles: ${merged.unknown.map((a) => `"${a}"`).join(", ")}. Use a label word for word from ${labels.join(", ")}, or add the angle to new_angles.`] });
      }
      const io = { supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation };
      const fixThese = faultsOf(merged);
      if (fixThese.length) await recordCheckRejection({ ...io, tool: "add_angle_options", errors: fixThese });
      if (fixThese.length && !v2) return JSON.stringify({ recorded: false, fix_these: fixThese });
      const saved = await persistAngleOptions({
        ...io, productId, options: merged.options, buyerRead: version.buyer_read, heard: null,
        changeSummary: `Here are ${v2 ? MORE_IDEAS : MORE_CONCEPTS} more. Everything you already checked is still checked.`,
      });
      if (!saved?.persisted) return notSaved("options", saved);
      const savedConcepts = await persistConcepts({ ...io, productId, concepts: merged.concepts });
      if (!savedConcepts?.persisted) return notSaved("concepts", savedConcepts);
      return JSON.stringify(withNotes({ recorded: true, added: merged.added.map((c) => c.id), ...(v2 ? menuTake(input.ads) : { say_nothing_more: true }) }, v2 ? [...fixThese, ...(input.leftover || [])] : []));
    },
  });
}

/**
 * Puts the angle picker back up. Owner call 2026-09-29: Esc closes the picker so the owner can
 * talk to Blot, and "show me the angles again" has to bring it back, checks and all. The turn's
 * message is the menu itself, assembled in composeStepDocument from this flag.
 */
export function createShowAnglePickerTool(ctx) {
  return tool({
    description: "Put the angle picker back up, unchanged, when the owner asks to see the angles or the options again.",
    inputSchema: z.object({}),
    execute: async () => {
      ctx.reshowPicker = true;
      return JSON.stringify({ shown: true, say_nothing_more: true });
    },
  });
}
