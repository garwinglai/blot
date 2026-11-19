/**
 * What the ad step writes: whole ads, one flat list, in the shape of the 2026-09-29 experiment.
 *
 * ⚠️ NO MENUS OF IDEAS IN HERE (owner call 2026-10-01). The old concept schema made every ad pick
 * a format from twelve, a motivation from fourteen and a hex ground, and a model shown a list of
 * twelve formats makes those twelve. The experiment named a few examples and left the rest open.
 * The three tags results pool on come LAST, as labels on an ad already written, never as the
 * choice it was written from (key order decides what is thought first: project_analysis_one_verdict).
 *
 * ideasToMenu turns this into the menu record everything downstream already reads.
 */
import { z } from "zod";
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { FORMATS, HOOK_TYPES, OFFER_KINDS } from "@/lib/ads/creative/creativeTags";
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";

export const adIdeaSchema = z.object({
  who: z.string().describe("Who this ad is for, in a few words."),
  feel: z.string().describe("What they feel about it, in their own words."),
  awareness: z.string().describe(`What they already know: one of ${AWARENESS_STAGES.join(", ")}.`),
  argument: z.string().describe("The argument this ad makes, in a few plain words the owner would recognise, with no dash or semicolon: it names the ad. Ads that make the same argument say it the same way."),
  why: z.string().describe("Why this buyer acts on it, in one sentence."),
  format: z.string().describe("What kind of picture it is, in a few words: whatever works for this ad."),
  why_it_stops: z.string().describe("Why it stops the scroll, in one sentence."),
  // ⚠️ AS MANY WORDS AS IT NEEDS (owner call 2026-10-11). The old 8-word cap made every ad one line.
  on_image_words: z.string().describe('Every word on the image, exactly, in reading order, each piece (a headline, a supporting line, a label, a caption) on its own line; "" when the picture says it alone.'),
  // ⚠️ AFTER THE WORDS, NEVER BEFORE (dogfood 2026-10-26): the prompt sets the words already written.
  // Key order decides what is thought first (project_analysis_one_verdict).
  image_prompt: z.string().describe("The whole ad, for the image model (how to write image_prompt, above)."),
  picture: z.string().describe("One sentence on what the ad shows, for the owner."),
  headline: z.string().describe("40 characters at most, so none of it is cut, shown under the image: the reason to act or the name of the thing, never a slogan."),
  primary_text: z.string().describe(
    "Shown above the image, and all of it shows: 125 characters at most, the point where Meta cuts to \"See more\". "
    + "One or two short sentences that stop this buyer and give them the reason to tap.",
  ),
  description: z.string().describe("27 characters at most, so none of it is cut, shown under the headline, and the least read line: one detail the rest of this ad does not say."),
  cta: z.string().describe(`The button Meta puts under the ad, the one this buyer is ready to press for what the page offers: one of ${META_CTAS.join(", ")}.`),
  // ⚠️ STRINGS, NOT ENUMS, FOR EVERY LIST IN HERE (test set 2026-10-01). One value off a list rejects
  // the whole menu, and the two service businesses kept failing on both models, most likely on a
  // button like CALL_NOW that Meta's list lacks. ideasToMenu snaps each value onto its list.
  kind: z.string().describe(`Only for sorting results afterwards: the closest of ${FORMATS.join(", ")}.`),
  hook_type: z.string().describe(`Only for sorting results: how the words on the image open, one of ${HOOK_TYPES.join(", ")}.`),
  offer: z.string().describe(`Only for sorting results: the offer the ad leads with, one of ${OFFER_KINDS.join(", ")}.`),
});


export const ideasInputSchema = z.object({
  buyer_read: z.string().describe("The buyer in their own voice, two or three sentences, written before any ad. Said back to the owner so they can correct it."),
  ads: z.array(adIdeaSchema).min(1).max(12).describe("The ads, in the order you would bet on them."),
  heard: z.string().nullable().describe("One short sentence to the owner, printed first: what they just told you and what you will do with it. Null on a second set."),
  change_summary: z.string().nullable().describe("On a second set: what you changed and why. Null the first time."),
});

export const MORE_IDEAS = 5;
export const MAX_CHAT_ADS = 4;

/**
 * ⚠️ AN IMAGE ASKED FOR OUTSIDE A CAMPAIGN HAS NO COPY (owner call 2026-10-02): the owner asked for
 * a picture, and with no campaign there is no primary text, headline or button for it to run with.
 * Only a draft's ad or a live campaign's test writes them, because those run.
 */
export const imageIdeaSchema = adIdeaSchema.omit({ headline: true, primary_text: true, description: true, cta: true });

/** An ad (or a few) asked for in chat: written whole, the same way the campaign's are. */
export const chatIdeasSchema = (count, { copy = true } = {}) => z.object({
  buyer_read: z.string().describe("The buyer in their own voice, two or three sentences, written before any ad."),
  ads: z.array(copy ? adIdeaSchema : imageIdeaSchema).length(count).describe(count === 1 ? "The one ad." : `Exactly ${count} ads, each a different bet.`),
});

export const moreIdeasInputSchema = z.object({
  ads: z.array(adIdeaSchema).min(MORE_IDEAS).max(MORE_IDEAS).describe(`Exactly ${MORE_IDEAS} new ads, each a different bet from every one already up.`),
});

/**
 * propose_concepts on the v2 road: the owner named or typed their own angles, so the ads for them
 * are written here, whole, the same way the menu's are.
 */
export const typedIdeasInputSchema = z.object({
  heard: z.string().nullable().describe("One short sentence to the owner, printed first: what they just told you and what you will do with it."),
  change_summary: z.string().nullable().describe("On a second set: what you changed and why. Null the first time."),
  ads: z.array(adIdeaSchema).min(1).max(12).describe(
    "One or two finished ads for each chosen angle, in the order they were chosen, strongest first. `argument` is the chosen angle's label, word for word.",
  ),
});

/**
 * What the chat sends when it asks for ads on the v2 road: the ads themselves are written by
 * writeAdIdeas, on the brief the test script grades, never inside the chat turn.
 */
export const adsRequestSchema = z.object({
  heard: z.string().nullable().describe("One short sentence to the owner, printed first: what they just told you and what you will do with it. Null on a second set."),
  owner_asked: z.string().nullable().describe("What the owner said in this chat about what the ads should say, show or avoid, in their own words. Null when they said nothing about the ads."),
});

export const moreAdsRequestSchema = adsRequestSchema.pick({ owner_asked: true });
