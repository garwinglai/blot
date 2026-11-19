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
import { CAROUSEL_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";

export const adIdeaSchema = z.object({
  who: z.string().describe("Who this ad is for, in a few words."),
  feel: z.string().describe("What they feel about it, in their own words."),
  awareness: z.string().describe(`What they already know: one of ${AWARENESS_STAGES.join(", ")}.`),
  argument: z.string().describe("The argument this ad makes, in a few plain words the owner would recognise, with no dash or semicolon: it names the ad. Ads that make the same argument say it the same way."),
  why: z.string().describe("Why this buyer acts on it, in one sentence."),
  format: z.string().describe("What kind of picture it is, in a few words: whatever works for this ad."),
  why_it_stops: z.string().describe("Why it stops the scroll, in one sentence."),
  // ⚠️ PICTURE OR LAYOUT, CHOSEN PER AD, AND AS MANY WORDS AS IT NEEDS (owner call 2026-10-11). The
  // old 8-word cap and "photo or designed" made every ad a busy layout; the chat's middle ground
  // (v3/craft.js) graded best on all five businesses and is now every path's.
  on_image_words: z.string().describe('Every word on the image, exactly, in reading order, each piece (a headline, a supporting line, a label, a caption) on its own line; "" when the picture says it alone.'),
  // ⚠️ AFTER THE WORDS, NEVER BEFORE (dogfood 2026-10-26). Chosen first, the build was committed to
  // "picture" before the words were written: a 16-word customer quote went to the image model, which
  // dropped "showed up" from it. Key order decides what is thought first (project_analysis_one_verdict).
  build: z.string().describe("picture or layout, chosen from the words you just wrote (how each ad is built, above)."),
  image_prompt: z.string().nullable().describe("A picture build's whole ad, for the image model (how to write image_prompt, above). Null for a layout."),
  picture: z.string().describe("A layout's brief for the designer, in one or two sentences they could build from, with the real words in any screen or conversation. For a picture build, one sentence on what it shows."),
  photo: z.string().nullable().describe(
    "A layout's photograph, whenever it shows anything real (the product, a person, a room, the photos inside a chat or a wall of product shots), "
    + "as one photograph with no words, logos or text in it, under 50 words. Several real things are one photograph of all of them, and a board, a wall or a grid of many shots is one photograph with every shot in it different (setting, angle, light, props), never one shot repeated. When the ad shows one thing becoming many (one photo in, a board of ads out), the photograph holds both. "
    // ⚠️ HOW IT WAS SHOT, CHOSEN PER AD (owner call 2026-10-01). Faces came back too polished to
    // pass as real on the software ads. One look for every photo would be a template, so the idea
    // names the way this ad would really be shot, and an editorial or studio shoot stays open.
    + "Say how it was really taken, as that moment (how the picture feels, above): a phone photo, a customer's own shot, a candid moment, or a clean studio shot when the product is the hero. "
    // ⚠️ A SCREEN'S CONTENT IS NEVER PHOTOGRAPHED (live test 2026-10-02): the image model paints
    // it as clip art. The photograph gets the device switched off, the layout draws the screen.
    + "A phone, laptop or screen in the photograph is switched off: what a screen says is built by the layout, where its words come out real, so an ad about software builds that screen in picture and never leaves it dark. "
    + "Null for a picture build, and when everything in a layout is type, a screen, a chart or numbers.",
  ),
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

/**
 * ⚠️ A CAMPAIGN'S ADS MAY BE CAROUSELS, ONLY WHILE THE SWITCH IS ON (owner call 2026-10-03: campaign
 * drafts only, never plain chat). The writer marks the ad; its cards are written at the build
 * (writeOpenBoxes), from the ad the owner picked. Last, so it is decided on an ad already written.
 */
const menuAdSchema = CAROUSEL_ADS_ENABLED
  ? adIdeaSchema.extend({
    carousel: z.boolean().describe("True when this ad's argument needs several steps a swipe shows best (a process, a before and after, several proofs, a set of products): it is then built as a carousel of square cards. False for one picture, which most ads are."),
  })
  : adIdeaSchema;

export const ideasInputSchema = z.object({
  buyer_read: z.string().describe("The buyer in their own voice, two or three sentences, written before any ad. Said back to the owner so they can correct it."),
  ads: z.array(menuAdSchema).min(1).max(12).describe("The ads, in the order you would bet on them."),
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
  ads: z.array(menuAdSchema).min(MORE_IDEAS).max(MORE_IDEAS).describe(`Exactly ${MORE_IDEAS} new ads, each a different bet from every one already up.`),
});

/**
 * propose_concepts on the v2 road: the owner named or typed their own angles, so the ads for them
 * are written here, whole, the same way the menu's are.
 */
export const typedIdeasInputSchema = z.object({
  heard: z.string().nullable().describe("One short sentence to the owner, printed first: what they just told you and what you will do with it."),
  change_summary: z.string().nullable().describe("On a second set: what you changed and why. Null the first time."),
  ads: z.array(menuAdSchema).min(1).max(12).describe(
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
