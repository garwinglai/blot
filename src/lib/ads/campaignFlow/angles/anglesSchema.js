/**
 * The ads themselves, as Blot puts them to the owner before anything is planned.
 *
 * ⚠️ THE SAME FIELDS THE STRATEGY'S ads[] CARRIES, and that is the point. Owner call
 * 2026-09-18 split the creative out of the plan so the two can be worked on separately:
 * the angles, hooks and copy are decided WITH the owner, and the media plan is then built
 * around ads that are already settled. If these drift apart from strategySchema's adSchema,
 * the build has to re-derive what the owner agreed, which is where re-typing loses it.
 *
 * `picture_direction` is the one field the strategy does not carry — see below.
 */
import { z } from "zod";
import { AWARENESS_STAGES, ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { CREATIVE_SOURCES } from "../strategy/strategySchema";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";

/** A set beyond this is not a test, it is a budget split nobody can read. */
export const MAX_ANGLE_ADS = 8;

/**
 * ⚠️ AN ANGLE IS AN ARGUMENT AND CAN CARRY MORE THAN ONE AD. The three angle fields
 * below describe the ANGLE; the rest describe the ad. Ads sharing an `angle` label carry
 * identical angle, angle_strategy and buyer_reason, and sit together in the array —
 * `checkAngles` holds all three, because everything downstream reads the grouping off
 * them: `deriveAngleKey` stamps `angle_strategy` as the ad's angle key at push, the ad
 * namer breaks ties inside an angle, and `seedCreativesFromAngles` walks positions in
 * order. This used to be one ad per angle, enforced by a per-AD uniqueness rule on
 * angle_strategy — which kept angle keys distinct (right) by forbidding a second
 * execution of the same argument (wrong).
 */
export const angleAdSchema = z.object({
  angle: z.string().describe("THE ANGLE: the argument this ad makes, in a few plain words. Ads that share this label are the same angle executed differently, and they must sit together in the array."),
  angle_strategy: z.enum(ANGLE_STRATEGIES).describe("THE ANGLE's buyer motivation. Every ad in an angle carries the same one, and no two angles in a set share one."),
  buyer_reason: z.string().describe("THE ANGLE's reason this buyer acts on it, specific to them. Every ad in the angle carries it word for word."),
  awareness: z.enum(AWARENESS_STAGES).describe("What this ad's reader already knows."),
  hook: z.string().describe(
    "THE LINE THAT GOES ON THE PICTURE, word for word, set large as the first thing anyone reads. "
    + "It is one execution of the angle, never the angle label repeated. Its whole job is to stop a "
    + "scroll, so it opens on something this reader has already lived through rather than on anything "
    + "only your product can see. A smaller line underneath it says what is being sold, so this one "
    + "does not have to carry the product's name — but it must not be a bare question either: a frame "
    + "that only asks has spent the strongest surface in the ad on setup. "
    + "Write it as long as it needs to be to land and no longer. Around ten words is what sets cleanly "
    + "at display size over two lines; past about fifteen it stops being read at a glance, which is the "
    + "only thing a feed gives it. Clarity first — a line short enough to be missed is wasted, not economical.",
  ),
  primary_text: z.string().describe(
    `The ad's primary text as it will run. Meta cuts it off at ${META_LIMITS.primary_text.display_max} characters behind a "See more" `
    + "almost nobody taps, so every word past that is written for no one. Keep the whole argument inside it.",
  ),
  /**
   * ⚠️ THE HEADLINE IS WHERE AN INVENTED FEATURE GETS SOLD, and length was the only rule on
   * it. Live 2026-09-23, Blot advertising Blot shipped "Blot grades every Meta ad you run" and
   * a picture showing a product card stamped with a big "D". Blot does not grade ads. It
   * returns verdicts — On track / Watching / Needs attention / Action needed — and the word
   * "grade" appears nowhere in the product record, the value props or the scraped site. The
   * headline is the one line a buyer holds the owner to, and this one promised a screen that
   * does not exist, on an ad pointing at a free trial.
   *
   * The picture had its own protection and it worked: pictureWords pulls every printed string
   * out of the image prompt and puts it in front of the owner, so the "D" card WAS approved.
   * Nothing did the same job for the copy's verbs. The rule here is the sourcing one this repo
   * already uses for `reassurance` in planCohortBriefs — name where the fact came from or do
   * not write it — because a describe() cannot check a claim, only demand a source for it.
   */
  headline: z.string().describe(
    `The headline under the image. Meta truncates it around ${META_LIMITS.headline.display_max} characters on a phone, so keep it inside that. `
    + "⚠️ IT NAMES WHAT THE PRODUCT DOES, so every verb in it has to be something the product "
    + "actually does, said the way the product record, the brand kit's value props or the landing "
    + "page read says it. If you cannot point at where a capability came from, it is not a "
    + "capability — build the headline on one you can. A plausible-sounding feature is the worst "
    + "thing an ad can carry: it is the line the buyer holds the owner to, and the product has to "
    + "do it on the day they arrive.",
  ),
  description: z.string().describe(
    `The support line under the headline, on the placements that render one: a short, concrete reinforcement — the offer, the guarantee, a specific proof — never a restatement of the headline. Meta truncates it hard at about ${META_LIMITS.description.display_max} characters, so keep it inside that. Always write one.`,
  ),
  creative_source: z.enum(CREATIVE_SOURCES).describe("owner_asset: a finished ad they shared runs as it is. owner_reference: a new picture is made from an image they shared or a Research ad. generate: a new picture from the product and the angle."),
  asset_id: z.string().nullable().describe("The [asset <id>] of the shared image this ad uses. Null when generated, or when the reference is a Research ad."),
  from_owner: z.boolean().describe("True when the owner wrote this angle, hook or copy."),
  picture_direction: z.string().describe(
    "ONLY what the OWNER asked this picture to show, in their own words, copied from their messages. "
    + "It is honored literally when the ad renders, so it must be theirs and not yours. "
    + "Leave it EMPTY (\"\") when they have not said anything about this ad's picture — the art "
    + "director designs the shot from the angle, which is better than a line you invented. "
    + "NEVER describe a picture here to show them: a description you write is not what gets made, "
    + "so it would collect agreement for an ad that will not exist.",
  ),
});

export const anglesInputSchema = z.object({
  /**
   * ⚠️ THIS IS THE ONLY PROSE BLOT WRITES AT THIS STEP, and it is a record field for the
   * same reason the strategy's `opening` was: the message the owner reads is assembled in
   * code from what was recorded, so anything Blot wants to say has to be recorded too.
   * Written straight to the owner and shown verbatim.
   */
  opening: z.string().describe(
    "Two or three sentences to the owner, before the ads: first a clause saying back the angles they "
    + "chose, in a few words and not as a list; then who they sell to and what those buyers are "
    + "actually trying to get done, then the one thing this set is built to find out. Their facts, from "
    + "[RESEARCH], in their words where you have them. Concrete and short. Not a summary of the research, "
    + "not a compliment about their brand, and never a fourth sentence.",
  ),
  ads: z.array(angleAdSchema).min(1).max(MAX_ANGLE_ADS)
    .describe("One entry per AD, in the order they run, with each angle's ads together. Position is identity: the first is Ad 1. How many ads an angle gets is yours to decide — one when the argument is simple, two or three when the argument is what you actually want read."),
  /**
   * ⚠️ REQUIRED WHEN THE SET IS BIGGER THAN THE BUDGET READS, and checkAngles enforces it.
   * Going over is a real call Blot is allowed to make; shipping over in silence is the one
   * thing it may not do. That used to be a line in the brief asking it to say so in the
   * message — which stopped being possible when the message became assembled, and the next
   * dogfood shipped 3 ads on a 2-ad budget with an opening that argued for two.
   */
  over_ceiling_reason: z.string().nullable().describe(
    "Only when you are writing MORE ads than WHAT THIS BUDGET CAN TEST supports. "
    // ⚠️ THE MESSAGE HAS ALREADY SAID THE REST. The line above this one states the ceiling,
    // the count and what the split costs the read, in code. Live 2026-09-22 this came back
    // as "This budget reads about 2 ads cleanly, but I'm putting up 3..." directly under a
    // sentence that had just said exactly that, so the owner read the same arithmetic twice.
    + "⚠️ DO NOT RESTATE THE CEILING, THE AD COUNT OR THE SLOWER READ — the message says all "
    + "three in the sentence immediately before yours. Write ONE COMPLETE SENTENCE, starting "
    + "with a capital letter, saying what the extra ad buys that the smaller set could not. "
    + "It is printed straight after that one, so it has to read as the next sentence and not "
    + "as a clause. Null when the set is inside the ceiling.",
  ),
  change_summary: z.string().nullable().describe("On a revision: what you changed and why. Null the first time."),
});
