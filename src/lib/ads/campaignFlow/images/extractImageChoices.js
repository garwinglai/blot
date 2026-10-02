/**
 * Read, from the owner's reply, where each chosen concept's picture comes from.
 *
 * Runs on the server before the turn's prompt is built, like every step reader here, so a
 * reply that answers closes the step on the turn it is given and the build starts at once.
 * A fast model because the owner is waiting, and nothing it returns is trusted on its own:
 * `verifyImageChoices` keeps only concepts that exist, pictures they really shared, and a
 * description that is the owner's own words.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { ownerWords, ownerReallySaid } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { IMAGE_SOURCES, REFERENCE_USES } from "./imagesRecord";

const RECENT_MESSAGES = 6;

export const imageChoicesSchema = z.object({
  answered: z.boolean().describe("True only when the owner said where at least one ad's picture comes from, or to generate them. False for a question of their own or a message about something else."),
  choices: z.array(z.object({
    ad: z.number().int().describe("The ad's number in the list they saw: 1 for the first, 2 for the second."),
    source: z.enum(IMAGE_SOURCES).describe("own_ad: run a finished ad of theirs as it is. reference: rebuild or borrow from an image they shared or a Research ad. describe: make a new picture to their description. generate: Blot designs it."),
    asset_id: z.string().nullable().describe("For own_ad or reference: the shared picture's id, copied exactly from the list. Null otherwise."),
    reference_index: z.number().int().nullable().describe("For a reference that is a Research ad: its index from the list. Null otherwise."),
    use: z.enum(REFERENCE_USES).nullable().describe("For reference only: remake_for_product keeps its layout and rebuilds it for their product; inspiration borrows the idea. Null otherwise."),
    description: z.string().nullable().describe("For describe only: what they want the picture to show, copied exactly from their message. Null otherwise."),
  })).describe("One entry per concept they gave a source for."),
  rest_generate: z.boolean().describe("True when they said to generate the ones they did not mention (\"generate the rest\")."),
});

/**
 * What survives, one per concept, and the rest set to generate when they asked for that.
 * Null when there is nothing to record, which keeps the step open. Pure.
 */
export function verifyImageChoices(object, { concepts = [], shared = [], references = [], transcript = [] } = {}) {
  if (!object?.answered) return null;
  const ids = new Set(concepts.map((c) => c.id));
  const assets = new Map((shared || []).filter((c) => c?.asset_id).map((c) => [c.asset_id, c]));
  const said = ownerWords(transcript);
  const out = new Map();

  for (const c of object.choices || []) {
    if (!ids.has(c?.concept_id) || out.has(c.concept_id)) continue;
    const asset = c.asset_id ? assets.get(c.asset_id) : null;
    if (c.source === "own_ad" && asset) {
      out.set(c.concept_id, { concept_id: c.concept_id, source: "own_ad", asset_id: asset.asset_id });
    } else if (c.source === "reference" && (asset || Number.isInteger(c.reference_index) && c.reference_index < references.length)) {
      // No image model recreates a clip, so a video can only ever run as it is.
      const video = asset?.kind === "video_ad";
      out.set(c.concept_id, video
        ? { concept_id: c.concept_id, source: "own_ad", asset_id: asset.asset_id }
        : { concept_id: c.concept_id, source: "reference", asset_id: asset?.asset_id || null, reference_index: asset ? null : c.reference_index, use: c.use || "inspiration" });
    } else if (c.source === "describe" && c.description && ownerReallySaid(said, c.description)) {
      out.set(c.concept_id, { concept_id: c.concept_id, source: "describe", description: c.description.trim().slice(0, 600) });
    } else if (c.source === "generate") {
      out.set(c.concept_id, { concept_id: c.concept_id, source: "generate" });
    }
  }
  if (object.rest_generate) {
    for (const id of ids) if (!out.has(id)) out.set(id, { concept_id: id, source: "generate" });
  }
  return out.size ? [...out.values()] : null;
}

/**
 * ⚠️ THE MODEL SEES ONLY THE NUMBERS THE OWNER SAW (dogfood 2026-10-02). The ads were listed as
 * "2 (number 1 in the list they saw)" and "o1 (number 2 ...)", so "for 2, a split screen" was
 * read as id 2, the FIRST ad, and their description landed on the other ad. Now it answers by
 * list number and code maps the number to the concept, so an id can never be mistaken for one.
 */
const line = (c, i) => `- Ad ${i + 1}: ${c.hook || c.idea}`;

/** The model's answers by list number, as the concept ids verifyImageChoices reads. Pure. */
export function byListNumber(object, concepts = []) {
  if (!object) return object;
  const choices = (object.choices || []).map(({ ad, ...c }) => ({ ...c, concept_id: concepts[ad - 1]?.id ?? null }));
  return { ...object, choices };
}
const sharedLine = (c) => `- ${c.asset_id}${c.name ? ` named "${c.name}"` : ""} (${c.kind === "video_ad" ? "a video" : c.kind === "finished_ad" ? "a finished ad" : "a photo"})${c.shows ? `: ${c.shows}` : ""}`;

export async function extractImageChoices({ transcript, concepts, shared = [], references = [], meter, generate = generateObjectWithFallback }) {
  const prompt = [
    "Read the end of this conversation about a Meta ad campaign. The owner was asked where each ad's picture should come from.",
    `The ads:\n${concepts.map(line).join("\n")}`,
    shared.length ? `Pictures they shared:\n${shared.filter((c) => c?.asset_id).map(sharedLine).join("\n")}` : "They have shared no pictures.",
    references.length ? `Ads from Research they dragged in, by index:\n${references.map((_, i) => `- ${i}`).join("\n")}` : "",
    "Read ONLY what the OWNER said. A description must be copied from their message exactly.",
    "",
    (transcript || []).slice(-RECENT_MESSAGES).map((m) => `${m.role === "user" ? "OWNER" : "BLOT"}: ${String(m.content || "").slice(0, 800)}`).join("\n\n"),
  ].filter(Boolean).join("\n");

  try {
    const { object } = await generate("fast", { schema: imageChoicesSchema, prompt, temperature: 0, meter }, "claude-haiku");
    return verifyImageChoices(byListNumber(object, concepts), { concepts, shared, references, transcript });
  } catch (err) {
    console.error("[extractImageChoices] failed:", err?.message || err);
    return null;
  }
}
