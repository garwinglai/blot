/**
 * [CONCEPTS]: the ads the build writes copy for, one per chosen concept, in order.
 *
 * Each line carries what is already settled: the angle, the hook word for word, the idea,
 * and where the picture comes from. The build writes only the copy, so this is everything
 * it needs to write the rest of each ad around. Pure. Empty until concepts are chosen.
 */
import { chosenConcepts } from "../concepts/conceptsRecord";
import { imageChoiceFor } from "../images/imagesRecord";

const PICTURE = {
  own_ad: "their own image, running as it is. Write the copy around what it already shows.",
  reference: "copied from a reference they chose",
  describe: "made to their description",
  generate: "you design it at render",
};

export function renderConceptsBlock({ concepts = null, images = null } = {}) {
  const chosen = [...chosenConcepts(concepts)].sort((a, b) => a.angle_index - b.angle_index || a.id.localeCompare(b.id));
  if (!chosen.length) return "";
  const line = (c, i) => {
    const pic = imageChoiceFor(images, c.id);
    return [
      `Ad ${i + 1} = ${c.id}${c.from_owner ? " (the owner's own)" : ""}`,
      `  angle: ${c.angle}`,
      `  hook: "${c.hook}"`,
      `  idea: ${c.idea}`,
      `  picture: ${pic ? PICTURE[pic.source] : PICTURE.generate}${pic?.source === "describe" ? `: "${pic.description}"` : ""}`,
    ].join("\n");
  };
  return `[CONCEPTS] The ads, in order. Write copy for each one under its id.\n${chosen.map(line).join("\n\n")}`;
}
