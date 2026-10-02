/**
 * [CONCEPTS]: the ads the build writes copy for, one per chosen concept, in order.
 *
 * Each line carries what is already settled: the angle, the hook word for word, the idea,
 * and where the picture comes from. The build writes only the copy, so this is everything
 * it needs to write the rest of each ad around. Pure. Empty until concepts are chosen.
 */
import { conceptOrder } from "../concepts/conceptsRecord";
import { imageChoiceFor } from "../images/imagesRecord";
import { conceptsToBuild } from "../strategy/buildConcepts";
import { tagLine } from "@/lib/ads/creative/creativeTags";
import { asDrawn } from "../strategy/adsFromConcepts";
import { isV2 } from "@/lib/ads/creative/v2/flag";

const PICTURE = {
  own_ad: "their own image, running as it is. Write the copy around what it already shows.",
  reference: "copied from a reference they chose",
  describe: "made to their description",
  generate: "you design it at render",
};

/**
 * ⚠️ THEIR OWN ADS RUN AS THEY ARE, SO THE COPY HAS TO MATCH THE PICTURE. Owner call
 * 2026-09-29: the words under an ad the owner made must fit what it already says and shows,
 * and anything drawn on it that can go stale (a date, a code, a price) is flagged to them.
 */
function ownAdLines(c) {
  return [
    `  their own ad${c.name ? ` "${c.name}"` : ""}, running as it is${c.kind === "video_ad" ? " (a video)" : ""}. Write the copy to fit what it shows and says.`,
    c.idea ? `  it shows: ${c.idea}` : null,
    c.hook ? `  words on it: "${c.hook}"` : null,
    c.dated_claims ? `  ⚠️ drawn on it and can go stale: "${c.dated_claims}". Tell the owner in the handoff, under what to check before launch.` : null,
  ];
}

/**
 * A v2 ad (creative/v2) arrives whole: the picture, its words and its copy were written together
 * at the concept step and the owner picked it on that basis. The build copies the drafted lines
 * unless a fact check sends one back, and never adds words to the picture.
 */
function v2Lines(head, c) {
  return [
    head,
    `  angle: ${c.angle}`,
    `  picture (${c.design.format}, ${c.design.render}): ${c.design.picture}`,
    `  words on it: ${c.hook ? `"${c.hook}"` : "none"}`,
    c.draft?.headline ? `  drafted headline: "${c.draft.headline}"` : null,
    c.draft?.primary_text ? `  drafted primary text: "${c.draft.primary_text}"` : null,
    c.draft?.description ? `  drafted description: "${c.draft.description}"` : null,
    "  finished: its copy is carried over, so write no entry for it unless propose_strategy sends a line back",
  ].filter(Boolean).join("\n");
}

export function renderConceptsBlock({ concepts = null, images = null, ownAds = null, research = null } = {}) {
  const chosen = [...conceptsToBuild({ concepts, ownAds, research })].sort(conceptOrder);
  if (!chosen.length) return "";
  const line = (c, i) => {
    const head = `Ad ${i + 1} = ${c.id}${c.from_owner ? " (the owner's own)" : ""}`;
    if (c.source === "own_ad") return [head, `  angle: ${c.angle}`, ...ownAdLines(c)].filter(Boolean).join("\n");
    if (c.needs_writing) {
      const what = c.source === "reference" ? `  their reference: ${c.idea}` : c.source === "describe" ? `  the picture they described, in their words: "${c.idea}"` : `  their idea, in their words: "${c.idea}"`;
      return [head, what, "  write it up in owner_ideas: the angle it argues, its hook and its tags, true to what they asked for"].join("\n");
    }
    const pic = imageChoiceFor(images, c.id);
    if (isV2(c) && (!pic || pic.source === "generate" || pic.source === "describe")) return v2Lines(head, asDrawn(c, images));
    const tags = tagLine(c.tags);
    return [
      head,
      `  angle: ${c.angle}`,
      `  hook: "${c.hook}"`,
      `  idea: ${c.idea}`,
      tags ? `  made of: ${tags}` : null,
      `  picture: ${pic ? PICTURE[pic.source] : PICTURE.generate}${pic?.source === "describe" ? `: "${pic.description}"` : ""}`,
    ].filter(Boolean).join("\n");
  };
  // Pulled from earlier in the chat without asking: the handoff says so, so they can check it.
  const earlier = ownAds?.from_earlier && chosen.some((c) => c.id?.startsWith("y"))
    ? "\nThe owner's own (the y ads) were taken from what they shared earlier in the chat, without asking again. Say so in one line of the handoff, with how each is used, so they can correct it."
    : "";
  return `[CONCEPTS] The ads, in order. Write copy for each one under its id.${earlier}\n${chosen.map(line).join("\n\n")}`;
}
