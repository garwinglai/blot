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

/** A set beyond this is not a test, it is a budget split nobody can read. */
export const MAX_ANGLE_ADS = 6;

export const angleAdSchema = z.object({
  angle: z.string().describe("The angle in a few plain words. Ads that share this label test the same angle."),
  angle_strategy: z.enum(ANGLE_STRATEGIES).describe("The buyer motivation it attacks. No two angles in a set share one."),
  buyer_reason: z.string().describe("The specific reason this buyer acts on it."),
  awareness: z.enum(AWARENESS_STAGES).describe("What this ad's reader already knows."),
  hook: z.string().describe("The opening line of the ad, word for word."),
  primary_text: z.string().describe("The ad's primary text as it will run."),
  headline: z.string().describe("The headline under the image."),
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
  ads: z.array(angleAdSchema).min(1).max(MAX_ANGLE_ADS)
    .describe("One entry per ad, in the order they run. Position is identity: the first is Ad 1."),
  change_summary: z.string().nullable().describe("On a revision: what you changed and why. Null the first time."),
});
