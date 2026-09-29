/**
 * The concepts the owner picks from, on their own. Assembled in code from the set on record.
 *
 * Only reached after the owner wrote an angle of their own: the angle menu normally carries
 * its concepts, so this is the second pick for that case alone. Same picker as the menu
 * (pickBlock), so the ids the owner sends are the ids the record holds. Pure. Empty string
 * when nothing is on record, so the caller falls back to what Blot actually said.
 */
import { currentConcepts, blotConceptPicks } from "../concepts/conceptsRecord";
import { deriveAdCapacity } from "../angles/adCapacity";
import { clean, join } from "./docFormat";
import { pickBlock } from "./pickBlock";

export function renderConceptsDocument({ concepts: record, research = null } = {}) {
  const version = currentConcepts(record);
  const concepts = version?.concepts || [];
  if (!concepts.length) return "";

  const angles = new Set(concepts.map((c) => c.angle_index)).size;
  const maxAds = deriveAdCapacity(research)?.max_ads;
  const n = Math.max(Number.isInteger(maxAds) && maxAds > 0 ? maxAds : angles, angles);
  const opener = clean(version.change_summary) || clean(version.heard) || null;

  return join(
    opener,
    `Here are a few ways to turn each angle into an ad. Each one is an ad, and this is the line it opens on. Your budget tests about **${n} ads**, so keep at least one per angle. I've checked the ones I'd run.`,
    pickBlock({ concepts, picked: blotConceptPicks(concepts, n), max: n }),
  );
}
