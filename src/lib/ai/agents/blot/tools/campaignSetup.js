/**
 * campaign_setup: everything Blot records while a campaign is being set up (step 4 of the
 * one-agent simplification, 2026-10-31).
 *
 * ⚠️ BLOT DRIVES, THE RECORDS STAY. A 13-step machine used to decide the step every turn, read the
 * owner's reply with five extra model calls and match exact button texts. Now Blot talks it through
 * and records what was settled here, into the same conversation records the build, the ad writer
 * and the panels read. The numbers the owner gives are still checked against their own words.
 */
import { tool } from "ai";
import { z } from "zod";
import { mergeTool } from "./mergeTool";
import { setupActionTools } from "./campaignSetupActions";
import { createChooseCampaignAnglesTool } from "@/lib/ai/agents/blot/simple/chooseCampaignAngles";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { chosenConcepts, readConceptsRecord } from "@/lib/ads/campaignFlow/concepts/conceptsRecord";
import { persistImageChoices, persistImagesConfirmed } from "@/lib/ads/campaignFlow/images/imagesRecord";
import { writeDescribedAd } from "@/lib/ads/creative/v3/describedAd";
import { wordsTheyAsked } from "@/lib/ads/creative/v3/askedWords";
import { isV2 } from "@/lib/ads/creative/v2/flag";

/** A described picture written once as the ad they described, so the build draws it their way. */
async function described({ research, concept, description, meter }) {
  const asked = await wordsTheyAsked(description, { meter });
  const { idea } = await writeDescribedAd({ research, description, words: asked === null ? concept.hook || null : asked, meter });
  return { hook: idea.on_image_words, build: idea.build, image_prompt: idea.image_prompt, photo: idea.photo, picture: idea.picture };
}

function picturesTool(ctx) {
  const { productId } = ctx.campaignSetup || {};
  return tool({
    inputSchema: z.object({
      choices: z.array(z.object({
        ad: z.string().describe("The ad's number as the owner saw it."),
        source: z.enum(["own_ad", "reference", "describe", "generate"]),
        asset_id: z.string().optional().describe("Their image, for own_ad or reference."),
        use: z.enum(["remake_for_product", "inspiration"]).optional().describe("For a reference: rebuild its layout, or take its feel."),
        description: z.string().optional().describe("For describe: their words."),
      })).describe("Where each ad's picture comes from. An ad they did not mention is generated."),
      confirm: z.boolean().optional().describe("True once they agreed to the pictures as you said them back."),
    }),
    execute: async ({ choices, confirm }) => {
      const io = { supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation };
      const concepts = chosenConcepts(readConceptsRecord(ctx.conversation, { productId }));
      if (!concepts.length) return { error: "no_angles_yet", fix: "Settle the angles first (action angles)." };
      const research = readResearch(ctx.conversation, { productId });
      const read = await Promise.all(choices.map(async ({ ad, ...c }) => {
        const concept = concepts.find((x) => x.id === String(ad));
        const choice = { ...c, concept_id: String(ad) };
        if (c.source !== "describe" || !concept || !isV2(concept)) return choice;
        return { ...choice, drawn: await described({ research, concept, description: c.description, meter: null }).catch(() => undefined) };
      }));
      const rest = concepts.filter((c) => !read.some((r) => r.concept_id === c.id)).map((c) => ({ concept_id: c.id, source: "generate", by_default: true }));
      await persistImageChoices({ ...io, choices: [...read, ...rest], nowIso: new Date().toISOString() });
      if (confirm) await persistImagesConfirmed({ ...io, nowIso: new Date().toISOString() });
      return { ok: true, recorded: read.length + rest.length, confirmed: Boolean(confirm) };
    },
  });
}

export function createCampaignSetupTool(ctx = {}) {
  const actions = setupActionTools(ctx);
  return mergeTool({
    description:
      "Set up a campaign and record what is settled; the build reads these records. "
      + "start: when they ask for a campaign (to run ads, launch, put a budget behind a product), start it here first; with a plan or campaign already in play it offers them a new chat instead. "
      + "save: product facts and the campaign's budget, goal, close rate, lead value or margin, passed as they said them, with their own words in the quote fields; a number they never typed is not saved. "
      + "Once budget and goal are known it reads their page, ad account and past campaigns and returns the open questions only they can answer, with what each decides. "
      + "refresh: read again after they fixed something or connected Meta. ask_card: the picker for an open account, pixel or comparison question. "
      + "continue_without: they said go on without the open questions. "
      + "offer: the money-off offer they confirmed (from their page or their words), or none. "
      + "own_ads: whether they have ads of their own, and what to do when theirs don't match what the budget reads. "
      + "angles: record the angles chosen (one ad per angle) and write those ads, once; record them again only when the angles change, since it writes the ads again. "
      + "pictures: where each ad's picture comes from, and confirm once they agree.",
    actions: {
      ...Object.fromEntries(Object.entries(actions).map(([k, t]) => [k, { tool: t }])),
      angles: { tool: createChooseCampaignAnglesTool(ctx) },
      pictures: { tool: picturesTool(ctx) },
    },
  });
}
