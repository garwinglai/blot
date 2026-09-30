/**
 * The matchup the owner confirms before the build: each ad, and where its picture comes from.
 *
 * Owner call 2026-09-29. Blot writes the explanation and any question in its own words; this
 * list and the tab are appended in code, so what they confirm is exactly what the record
 * holds. Drawn by the chat as rows with thumbnails (StrategyDoc `matchup`). Pure.
 */
import { chosenConcepts } from "../concepts/conceptsRecord";
import { imageChoiceFor, CONFIRM_BUILD_TEXT } from "../images/imagesRecord";
import { sayTab } from "./stepWayOut";
import { fence, join, clean } from "./docFormat";

const USE = {
  own_ad: "Your image, used as it is",
  remake_for_product: "Your reference, same layout rebuilt for your product",
  inspiration: "Your reference, for the idea",
  describe: "Made to your description",
  generate: "Blot makes it",
};

function row(concept, choice, sharedById, references) {
  const source = choice?.source || "generate";
  const shared = choice?.asset_id ? sharedById.get(choice.asset_id) : null;
  const reference = Number.isInteger(choice?.reference_index) ? references[choice.reference_index] : null;
  return {
    id: concept.id,
    hook: clean(concept.hook || concept.idea),
    use: source === "reference" ? USE[choice.use] || USE.inspiration : USE[source],
    note: source === "describe" ? clean(choice.description) : null,
    thumb: shared?.url || reference?.url || null,
    name: shared?.name ? clean(shared.name) : null,
  };
}

export function renderMatchupBlock({ concepts: record, images, research }) {
  const concepts = chosenConcepts(record);
  if (!concepts.length) return "";
  const sharedById = new Map((research?.sections?.creatives?.shared || []).map((c) => [c.asset_id, c]));
  const references = research?.sections?.creatives?.references || [];
  return join(
    fence("matchup", { items: concepts.map((c) => row(c, imageChoiceFor(images, c.id), sharedById, references)) }),
    "If anything's off, tell me here.",
    sayTab(CONFIRM_BUILD_TEXT),
  );
}
