/**
 * The picture question, asked once per ad, assembled in code.
 *
 * It lists the concepts the owner kept and the four places a picture can come from, and
 * the owner answers per ad in any mix ("my photo for 1a, generate the rest"). Nothing
 * here needs a model: the list is the record, and the options are fixed. Pure. Empty
 * string when no concepts are chosen.
 */
import { GENERATE_ALL_TEXT } from "../images/imagesRecord";
import { chosenConcepts } from "../concepts/conceptsRecord";
import { clean, join } from "./docFormat";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;

/**
 * ⚠️ IT SAYS BACK THE PICK FIRST, THEN ASKS. Owner call 2026-09-29: the owner just said they
 * have pictures in mind, so the message opens on what they chose, lists it, and asks what
 * they have for each. Anything they share, reference or describe is then said back as a
 * matchup to confirm (renderMatchupBlock) before the build.
 */
const pickedHeading = (record, n) => (record?.chosen_by === "blot"
  ? `Here ${n === 1 ? "is the ad" : `are the ${n} ads`} I'd run:`
  : `Here ${n === 1 ? "is the angle" : `are the ${n} angles`} you chose to test:`);

export function renderImagesDocument({ concepts: record, sharedCount = 0 } = {}) {
  const concepts = chosenConcepts(record);
  if (!concepts.length) return "";
  const list = concepts.map((c, i) => `${i + 1}. **${clean(c.hook || c.idea)}**`).join("\n");
  const shared = sharedCount
    ? `You've already shared ${sharedCount === 1 ? "one picture" : `${sharedCount} pictures`}. Tell me which ad each one goes with.`
    : null;

  return join(
    `${pickedHeading(record, concepts.length)}\n${list}`,
    "**Do you have specific images in mind for these?** Share your own ad to run as it is, share a reference for me to copy, or describe what you want. Tell me which ad each one is for, and I'll make any you don't mention.",
    shared,
    say(GENERATE_ALL_TEXT, GENERATE_ALL_TEXT),
  );
}
