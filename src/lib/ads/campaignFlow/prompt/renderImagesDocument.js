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

const ids = (concepts) => {
  const all = concepts.map((c) => c.id);
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
};

/** What was just picked, said back, so the step opens on the last answer. */
const heardPick = (record, concepts) => (record?.chosen_by === "blot"
  ? `I picked ${ids(concepts)}, leading with the strongest concept for each angle.`
  : `Going with ${ids(concepts)}.`);

export function renderImagesDocument({ concepts: record, sharedCount = 0 } = {}) {
  const concepts = chosenConcepts(record);
  if (!concepts.length) return "";
  const list = concepts.map((c) => `- **${c.id}** "${clean(c.hook)}"`).join("\n");
  const shared = sharedCount
    ? `You've already shared ${sharedCount === 1 ? "one picture" : `${sharedCount} pictures`}. Tell me which ad each one goes with.`
    : null;

  return join(
    heardPick(record, concepts),
    `Here are the ${concepts.length === 1 ? "ad" : `${concepts.length} ads`} we're running. Each one needs a picture.`,
    list,
    `For each one you can:\n${OPTIONS.map((o) => `- ${o}`).join("\n")}`,
    shared,
    "Mix them however you like, for example \"my photo for 1a, make the rest\". Or I can make all of them.",
    say(GENERATE_ALL_TEXT, GENERATE_ALL_TEXT),
  );
}
