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

const OPTIONS = [
  "**Use your own image.** Drop in a photo or a finished ad and I'll run it.",
  "**Copy a reference.** Share an ad you like, or drag one in from Research, and I'll make one like it for your product.",
  "**Describe it.** Tell me what the picture should show and I'll make it.",
  "**Let me make it.** I'll design the picture from the concept.",
];

/**
 * ⚠️ IT LEADS WITH THE PICTURES AND ENDS ON THE PICK. Owner call 2026-09-28: opening on "I
 * picked 1a and 2a" and then listing those same hooks read as the concepts step coming
 * back, so a tap that had moved the flow forward looked like it had not. The question is
 * about pictures, so it says so first, and the ads it is asking about close the message.
 */
const pickedHeading = (record) => (record?.chosen_by === "blot" ? "The ads I picked:" : "The ads you picked:");

export function renderImagesDocument({ concepts: record, sharedCount = 0 } = {}) {
  const concepts = chosenConcepts(record);
  if (!concepts.length) return "";
  const list = concepts.map((c) => `- **${c.id}** "${clean(c.hook)}"`).join("\n");
  const shared = sharedCount
    ? `You've already shared ${sharedCount === 1 ? "one picture" : `${sharedCount} pictures`}. Tell me which ad each one goes with.`
    : null;

  return join(
    `Now the pictures. Each ad needs one, and you choose where each comes from:\n${OPTIONS.map((o) => `- ${o}`).join("\n")}`,
    shared,
    "Mix them however you like, for example \"my photo for 1a, make the rest\". Or I can make all of them.",
    `${pickedHeading(record)}\n${list}`,
    say(GENERATE_ALL_TEXT, GENERATE_ALL_TEXT),
  );
}
