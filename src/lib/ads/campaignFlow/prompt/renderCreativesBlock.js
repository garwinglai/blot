/**
 * [THEIR CREATIVES]: what the owner has for this campaign and what each piece is for.
 *
 * ⚠️ WITHOUT THIS THE ADS STEP GUESSES AGAIN. The answer is collected one step earlier and
 * a tool result dies at the end of its turn, so the turn that writes the ads would have no
 * record of what the owner said their images were for — which is the whole question the
 * step exists to settle. Same failure and same remedy as [RESEARCH] and [ADS].
 *
 * The use ids are internal. They are rendered with their meaning attached so nothing
 * downstream has to look them up, and so Blot never has a reason to say the id itself.
 * Pure.
 */
import { creativesSettled, chosenCreatives } from "../creatives/creativesRecord";

const MEANS = {
  run_as_is: "runs untouched as its own ad — write the angle, hook and copy around what it already argues",
  remake_for_product: "its idea and layout kept, rebuilt around THEIR product, brand and words (never another brand's logo or claims)",
  inspiration: "a new picture that borrows the idea rather than the layout",
};

export function renderCreativesBlock(record, { sharedImages = [] } = {}) {
  if (!creativesSettled(record)) return "";
  const chosen = chosenCreatives(record);
  const thumbs = new Map((sharedImages || []).map((i) => [i?.asset_id, i?.url]).filter(([id, url]) => id && url));

  if (!chosen.length) {
    return "[THEIR CREATIVES] They were asked and have nothing to use, so every picture in this campaign is yours to make. Do not ask again.";
  }

  return [
    `[THEIR CREATIVES] Settled ${record.at}. ${chosen.length} piece${chosen.length === 1 ? "" : "s"} of theirs, and what each is for. Do not ask again.`,
    ...chosen.map((image) => [
      `- asset ${image.asset_id}: ${MEANS[image.use] || image.use}`,
      image.note ? `  they said: ${image.note}` : null,
      thumbs.get(image.asset_id) ? `  thumbnail url: ${thumbs.get(image.asset_id)}` : null,
    ].filter(Boolean).join("\n")),
  ].join("\n");
}
