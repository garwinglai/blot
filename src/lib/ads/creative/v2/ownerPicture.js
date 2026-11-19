/**
 * A v2 concept whose picture the owner described, drawn as the ad they described. Pure.
 *
 * ⚠️ THEIR AD, WRITTEN BY THE ONE WRITER (owner call 2026-10-11). `drawn` is that ad's picture
 * (v3/describedAd, with only the words they asked for); the concept's copy, which the owner picked
 * it for, stays. Unwritten (the writer failed), it has no image prompt, so the build writes it from
 * their description (writeOpenBoxes, picture_direction).
 */
import { ideaToConcept } from "./ideasToMenu";

export function withOwnerPicture(concept, description, drawn = null) {
  const words = String(description || "").trim();
  if (!words) return concept;
  if (!drawn?.image_prompt) {
    return { ...concept, ...(drawn?.hook && { hook: drawn.hook }), design: { format: "the owner's own picture", picture: words, owner_described: true } };
  }
  const { design } = ideaToConcept({ ...drawn, format: "the owner's own picture" });
  return { ...concept, hook: drawn.hook ?? concept.hook, design: { ...design, owner_described: true } };
}
