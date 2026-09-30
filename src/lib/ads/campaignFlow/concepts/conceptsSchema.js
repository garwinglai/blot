/**
 * The concepts Blot puts up under each chosen angle, and the owner's pick.
 *
 * A concept is one ad's idea before any of it is written: the line it opens on and how it
 * makes the angle's case. Short on purpose. The owner chooses between ideas here, and the
 * full copy is written at the build from the ones they kept. The array is Blot's own order
 * within each angle, strongest first, which is what the hand-it-back tab takes.
 */
import { z } from "zod";
import { conceptTagsSchema } from "@/lib/ads/creative/creativeTags";

export const conceptSchema = z.object({
  angle: z.string().describe("The chosen angle this concept executes: its label, word for word."),
  hook: z.string().describe(
    "The line the ad opens on, word for word. It is the line set large on the picture, so it has to stop "
    + "a scroll on its own and read at a glance.",
  ),
  idea: z.string().describe("One sentence on how this ad makes the angle's case: the scene, the contrast or the proof it leans on."),
  /**
   * ⚠️ WHAT THE AD IS MADE OF, SO RESULTS ADD UP. Owner call 2026-09-29 (Meta's Andromeda
   * delivery): an ad is a test of more than its angle. The picture decides the generated
   * layout, and all four are stamped on the live ad and pooled across campaigns.
   */
  tags: conceptTagsSchema,
});

export const conceptsInputSchema = z.object({
  heard: z.string().nullable().describe(
    "One short sentence to the owner, printed first: the angles they just chose, said back in your own words. "
    + "Null on a second set, where change_summary says what moved.",
  ),
  concepts: z.array(conceptSchema).min(2).max(12).describe(
    "Two or three concepts for each chosen angle, grouped by angle in the order they were chosen, each angle's strongest first.",
  ),
  change_summary: z.string().nullable().describe("On a second set: what you changed and why. Null the first time."),
});

export const conceptChoiceInputSchema = z.object({
  chosen_ids: z.array(z.string()).describe("The id of each concept the owner chose, as it was put up (1, 2). Only what they actually picked."),
  their_own: z.array(conceptSchema).describe("Concepts the owner described themselves, written up the same way in their words. Empty when they only picked from the list."),
  owner_said: z.string().describe("The owner's own words choosing them, quoted from their message."),
});
