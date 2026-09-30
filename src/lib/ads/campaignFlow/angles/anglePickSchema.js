/**
 * The angles put up for the owner to choose from, and the choice itself.
 *
 * ⚠️ AN OPTION IS AN ARGUMENT AND NOTHING ELSE. No hook, no copy, no picture — those are
 * the ads step's work, and writing them here would be writing four ads to throw three
 * away. The whole point of this step is that disagreeing is cheap: the owner reads five
 * one-line cases and keeps two, before anything has been drafted.
 *
 * ⚠️ THE ARRAY IS BLOT'S OWN ORDER OF PREFERENCE, and that is the only ranking there is.
 * A separate `recommended` list would be two lists that must agree, which this repo has
 * already paid for twice (campaignRecords.js, buildSimpleTools.js). The hand-it-back tab
 * takes the first N, so the order IS the recommendation.
 */
import { z } from "zod";
import { AWARENESS_STAGES, ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { conceptSchema, conceptsInputSchema } from "../concepts/conceptsSchema";
import { conceptV2Schema } from "@/lib/ads/creative/v2/designSchema";

/** How many concepts the picker's "Generate more" adds. */
export const MORE_CONCEPTS = 5;

/**
 * ⚠️ MORE OPTIONS THAN THERE IS ROOM FOR, ALWAYS. Owner call 2026-09-23: a budget that
 * carries two angles should still see at least five, because choosing is the point of the
 * step and a list the length of the answer is not a choice. The ceiling is where a list
 * stops being readable in a chat message.
 */
export const MIN_ANGLE_OPTIONS = 5;
export const MAX_ANGLE_OPTIONS = 8;

export const angleOptionSchema = z.object({
  label: z.string().describe(
    "THE ARGUMENT, in a few plain words. It is the only thing the owner sees of this option, "
    + "so it has to say the argument on its own, and two options must never be sayable as the "
    + "same thing. Not a hook, not a headline: those are written later, once this one is chosen.",
  ),
  argument: z.string().describe(
    "One sentence saying what this ad would actually claim, in the owner's own terms. Plain "
    + "enough that someone who has never seen an ad brief can tell it apart from the option "
    + "above it. Keep it under about 25 words — this is a bullet in a list, not a paragraph.",
  ),
  buyer_reason: z.string().describe(
    "Why THIS buyer acts on it, specific to them and drawn from what the business says it "
    + "does, who the owner says they sell to, and what their page says. One sentence.",
  ),
  angle_strategy: z.enum(ANGLE_STRATEGIES).describe(
    "The buyer motivation this argument works on. A tag the results are read by, nothing more.",
  ),
  awareness: z.enum(AWARENESS_STAGES).describe("What the reader of this ad already knows."),
});

/**
 * ⚠️ AN OPTION ON THE MENU CARRIES ITS OWN OPENING LINES. Owner call 2026-09-28: the angle
 * and the concepts under it were two menus, read and typed at twice. Now the owner picks
 * ads, and an angle is chosen by keeping one of its lines. Only hooks and one sentence
 * each: the copy and the picture still wait for the build.
 */
export const menuOptionSchema = angleOptionSchema.extend({
  concepts: z.array(conceptSchema.omit({ angle: true })).min(2).max(3).describe(
    "Two concepts for this angle, strongest first: two different ways of opening an ad that makes this "
    + "argument, never rewordings of one line. A third only when it is genuinely a different way in.",
  ),
});

export const angleOptionsInputSchema = z.object({
  /**
   * ⚠️ THE BUYER, SAID BACK BEFORE THE LIST. The owner is about to be asked to choose
   * arguments for someone, so they have to see who Blot thinks that someone is first — and
   * correct it here if it is wrong, which is far cheaper than finding out from the ads.
   * Their own words from the kit where they exist.
   */
  buyer_read: z.string().describe(
    "One or two sentences on who this is aimed at and what they are trying to get done, from "
    + "[RESEARCH] and in the owner's own words where you have them. This is said back to them "
    + "so they can correct it. Not a compliment, not a summary of their brand.",
  ),
  options: z.array(menuOptionSchema).min(MIN_ANGLE_OPTIONS).max(MAX_ANGLE_OPTIONS).describe(
    `The angles worth testing, ${MIN_ANGLE_OPTIONS} at least, IN YOUR OWN ORDER OF PREFERENCE — `
    + "strongest first. The owner may hand the choice back, and when they do the top ones are "
    + "what runs, so the order is a real recommendation and not a list you happened to write.",
  ),
  /**
   * ⚠️ THE MENU IS ASSEMBLED, SO THE ACKNOWLEDGEMENT HAS TO BE A FIELD. Anything typed in the
   * reply is discarded, and live 2026-09-28 the owner said "Generate for me, I have no images
   * to share" and the next thing they read was "Here's the buyer I'm writing these for."
   */
  heard: z.string().nullable().describe(
    "One short sentence to the owner, printed first: their last answer said back in your own words, "
    + "and what you will do with it. No stock opener like "
    + "\"Got it\". Null on a second set, where change_summary says what moved.",
  ),
  change_summary: z.string().nullable().describe("On a second set: what you changed and why. Null the first time."),
});

export const angleChoiceInputSchema = z.object({
  chosen_labels: z.array(z.string()).describe(
    "The `label` of each angle the owner chose, word for word as it was put up. Only what they "
    + "actually picked — if they were unclear about one of them, ask rather than guessing.",
  ),
  their_own: z.array(angleOptionSchema).describe("Angles the owner described themselves, written up the same way, in their words. Empty when they only picked from the list."),
  owner_said: z.string().describe("The owner's own words choosing them, quoted from their message."),
});

/**
 * The picker's "Generate more" (owner call 2026-09-29): five more concepts added under the ones
 * already up. The ids the owner sees never move: a concept under an existing angle takes the
 * next letter, and a new angle is added after the last one.
 */
export const moreConceptsInputSchema = z.object({
  new_angles: z.array(angleOptionSchema).max(MORE_CONCEPTS).describe(
    "Angles not on the menu yet, if any of the new concepts argue one. Empty when every new concept argues an angle already up.",
  ),
  concepts: z.array(conceptSchema).min(MORE_CONCEPTS).max(MORE_CONCEPTS).describe(
    `Exactly ${MORE_CONCEPTS} new concepts, each different from every one already up: a different picture, a different person `
    + "it speaks to, or a different way in. `angle` is the label of an angle on the menu or one of new_angles, word for word.",
  ),
});

/**
 * Creative v2 (flag.js): the same menu, but every concept is a whole ad, the picture, the
 * words on it, how it renders and its copy drafted together. Same shape everywhere else,
 * so the records, ids and picker read it unchanged.
 *
 * ⚠️ AS MANY ADS AS THE BUDGET RUNS, PLUS TWO (owner call 2026-09-30), not five angles of two.
 * Ten whole ads for a budget that runs two spread the model thin, and the extra eight were
 * where the repeats came from. The count is the brief's to say (anglePickBrief); the schema
 * only keeps the menu a menu.
 */
export const menuOptionV2Schema = angleOptionSchema.extend({
  concepts: z.array(conceptV2Schema.omit({ angle: true })).min(1).max(3).describe(
    "The ads that make this argument, strongest first, each a different kind of picture.",
  ),
});

export const angleOptionsInputV2Schema = angleOptionsInputSchema.extend({
  buyer_read: z.string().describe(
    "The buyer in their own voice: two or three sentences of what they would say to a friend about the problem, and where they are "
    + "(not aware of it, feeling it, comparing options, or already know this business). Written before any ad, and said back to the owner so they can correct it.",
  ),
  options: z.array(menuOptionV2Schema).min(1).max(MAX_ANGLE_OPTIONS).describe(
    "The arguments, strongest first, each holding its ads. The owner may hand the choice back, and then the top ads run.",
  ),
});

export const moreConceptsInputV2Schema = moreConceptsInputSchema.extend({
  concepts: z.array(conceptV2Schema).min(MORE_CONCEPTS).max(MORE_CONCEPTS).describe(
    `Exactly ${MORE_CONCEPTS} new ads, each different from every one already up: a different picture, person or way in. `
    + "`angle` is the label of an angle on the menu or one of new_angles, word for word.",
  ),
});

/**
 * propose_concepts on the v2 road: the owner named or typed their own angles, so the ads for them
 * are written here, whole, the same way the menu's are. Without it a typed angle fell back to the
 * old road (hook only, then the cohort brief and art director drew it).
 */
export const conceptsInputV2Schema = conceptsInputSchema.extend({
  concepts: z.array(conceptV2Schema).min(1).max(12).describe(
    "One or two finished ads for each chosen angle, grouped by angle in the order they were chosen, strongest first. "
    + "`angle` is the chosen angle's label, word for word.",
  ),
});
