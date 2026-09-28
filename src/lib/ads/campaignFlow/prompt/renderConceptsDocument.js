/**
 * The concepts the owner picks from, assembled in code from the set on record.
 *
 * Assembled for the same reason the angle menu is: the ids the owner types ("1a and 2b")
 * have to be the ids the record holds, and the tab has to be on every one of these
 * messages or the step can only be finished by typing. Pure. Empty string when nothing is
 * on record, so the caller falls back to what Blot actually said.
 */
import { currentConcepts, BLOT_PICKS_CONCEPTS_TEXT } from "../concepts/conceptsRecord";
import { deriveAdCapacity } from "../angles/adCapacity";
import { clean, join, sentence } from "./docFormat";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;

const conceptLine = (c) => `- **${c.id}** "${clean(c.hook)}"${clean(c.idea) ? `\n  ${sentence(c.idea)}` : ""}`;

/** Grouped under their angle, in the order the owner chose the angles. */
function grouped(concepts) {
  const byAngle = new Map();
  for (const c of concepts) byAngle.set(c.angle_index, [...(byAngle.get(c.angle_index) || []), c]);
  return [...byAngle.keys()].sort((a, b) => a - b)
    .map((k) => `**${k + 1}. ${clean(byAngle.get(k)[0].angle)}**\n${byAngle.get(k).map(conceptLine).join("\n")}`)
    .join("\n\n");
}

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
    `Here are a few ways to turn each angle into an ad. Each concept is one ad: the line it opens on, and how it makes the case. Your budget tests about **${n} ads**, so pick up to ${n}, at least one per angle.`,
    grouped(concepts),
    "Pick by number (like 1a and 2b), write a concept of your own, or let me pick.",
    say(BLOT_PICKS_CONCEPTS_TEXT, BLOT_PICKS_CONCEPTS_TEXT),
  );
}
