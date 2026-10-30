/**
 * The pictures question, assembled in code, under the ads the owner chose.
 *
 * Two ways on (owner call 2026-10-28): talk the pictures through with Blot, or have Blot make
 * them all and build. Their own picture, a reference or a description still works whenever they
 * share one. Nothing here needs a model: the list is the record and the buttons are fixed. Pure.
 * Empty string when no concepts are chosen.
 */
import { GENERATE_ALL_TEXT, DISCUSS_IMAGES_TEXT } from "../images/imagesRecord";
import { chosenConcepts } from "../concepts/conceptsRecord";
import { clean, join } from "./docFormat";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;

/**
 * ⚠️ IT SAYS BACK THE PICK FIRST, THEN ASKS. The list is numbered so "the second one" means
 * the same ad to the owner and to the reader of their answer (extractImageChoices). Anything
 * they share, reference or describe is said back as a matchup to confirm before the build.
 */
const pickedHeading = (record, n) => (record?.chosen_by === "blot"
  ? `Here ${n === 1 ? "is the ad" : `are the ${n} ads`} I'd run:`
  : `Here ${n === 1 ? "is the ad" : `are the ${n} ads`} you chose to test:`);

export function renderImagesDocument({ concepts: record, sharedCount = 0 } = {}) {
  const concepts = chosenConcepts(record);
  if (!concepts.length) return "";
  const list = concepts.map((c, i) => `${i + 1}. **${clean(c.angle || c.hook || c.idea)}**${c.hook && c.angle ? `: ${clean(c.hook)}` : ""}`).join("\n");
  const shared = sharedCount
    ? `You've already shared ${sharedCount === 1 ? "one picture" : `${sharedCount} pictures`}. Tell me which ad each one goes with.`
    : null;

  return join(
    `${pickedHeading(record, concepts.length)}\n${list}`,
    "**Want to talk through the pictures together, or have me make them and build the campaign?** You can also share your own image or a reference for any of them.",
    shared,
    [say(DISCUSS_IMAGES_TEXT, DISCUSS_IMAGES_TEXT), say(GENERATE_ALL_TEXT, GENERATE_ALL_TEXT)].join("\n"),
  );
}
