/**
 * The one ad the owner described, written by the one writer (writeAdIdeas, kind "described") and
 * drawn like any other ad, by the image model.
 *
 * ⚠️ EXACTLY THEIR AD, IN EVERY PATH (owner calls 2026-10-10, 2026-10-11). Plain chat, a live
 * campaign and a campaign being built all come here. Nothing of Blot's is added, and the only words
 * on the image are the ones they asked for (askedWords), set back after the writer so they are never
 * the writer's. Their claims are theirs: what the facts do not support is said, never rewritten, so
 * the truth judge runs after the writer instead of inside it.
 */
import { adWriterPrompt, writeAdIdeas, asJudged } from "@/lib/ads/creative/v2/writeAdIdeas";
import { chatIdeasSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { ideasToOptions } from "@/lib/ads/creative/v2/ideasToMenu";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { judgeClaims } from "./judgeClaims";
import { wordsTheyAsked } from "./askedWords";

const JUDGE_MS = 45000;

/**
 * @param {{ research, description: string, words?: string|null, copy?: boolean, offer?: string|null, screen?: boolean, meter? }} args
 *   words: the text they asked for, null for none, undefined when it could not be read.
 *   copy: true when the ad runs (a campaign), so it gets a headline and primary text.
 *   deadline: when the writing must be done, in a chat turn (turnClock.js).
 * @returns {Promise<{ idea: object, checkThese: string[] }>} idea in the shape writeAdIdeas writes
 */
export async function writeDescribedAd({ research, description, words = undefined, copy = false, offer = null, screen = false, ownerSaid = null, meter = null, deadline = null }) {
  const prompt = adWriterPrompt({ kind: "described", research, productTitle: research?.sections?.product?.title || null, description, words, imageOnly: !copy, screen });
  const check = (o) => checkV2Concepts(menuConcepts(ideasToOptions(o.ads)), research, { offer, typed: description });
  const { object, faults } = await writeAdIdeas({ prompt, schema: chatIdeasSchema(1, { copy }), check, meter, repairs: 1, deadline });
  const idea = { ...object.ads[0], ...(words !== undefined && { on_image_words: words || "" }) };
  // The judge reads only when it can finish before the drawing's time; otherwise the owner is told.
  const inTime = !deadline || deadline - Date.now() > JUDGE_MS;
  const found = research?.sections && inTime ? await judgeClaims({ ads: [asJudged(idea)], research, ownerSaid, meter }) : [];
  const unread = research?.sections && !inTime ? ["There was no time left to check this ad's claims against the business's facts, so read it before it runs."] : [];
  return { idea, checkThese: [...faults, ...found.flatMap((f) => f.problems), ...unread] };
}

/**
 * The picture of a campaign ad the owner described, written once as their ad, so the build draws it
 * their way (withOwnerPicture). The concept keeps its copy; `hook` stands in as the words when their
 * description asked for none. Shared by the angles step and the pictures step.
 */
export async function describedPicture({ research, description, hook = null, meter = null }) {
  const asked = await wordsTheyAsked(description, { meter });
  const { idea } = await writeDescribedAd({ research, description, words: asked === null ? hook : asked, meter });
  return { hook: idea.on_image_words, image_prompt: idea.image_prompt, picture: idea.picture };
}
