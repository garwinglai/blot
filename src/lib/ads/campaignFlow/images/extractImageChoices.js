/**
 * Read, from the owner's reply, where each chosen concept's picture comes from.
 *
 * Runs on the server before the turn's prompt is built, like every step reader here, so a
 * reply that answers closes the step on the turn it is given and the build starts at once.
 * A fast model because the owner is waiting, and nothing it returns is trusted on its own:
 * `verifyImageChoices` keeps only concepts that exist, pictures they really shared, and a
 * description that is the owner's own words, or a picture Blot suggested word for word that
 * the owner agreed to (owner call 2026-10-28: the pictures can be talked through).
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { ownerWords, ownerReallySaid, blotShowed } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { IMAGE_SOURCES, REFERENCE_USES, GENERATE_ALL_TEXT, saidDiscussImages } from "./imagesRecord";

const RECENT_MESSAGES = 6;

export const imageChoicesSchema = z.object({
  answered: z.boolean().describe("True only when the owner said where at least one ad's picture comes from, agreed to a picture Blot suggested, or said to generate them. False for a question of their own, a request to talk the pictures through, or a message about something else."),
  choices: z.array(z.object({
    ad: z.number().int().describe("The ad's number in the list they saw: 1 for the first, 2 for the second."),
    source: z.enum(IMAGE_SOURCES).describe("own_ad: run a finished ad of theirs as it is. reference: rebuild or borrow from an image they shared or a Research ad. describe: make a new picture to a description, either their own words or a picture Blot suggested that they agreed to or changed. generate: Blot designs it from scratch, with nothing about the picture agreed."),
    asset_id: z.string().nullable().describe("For own_ad or reference: the shared picture's id, copied exactly from the list. Null otherwise."),
    reference_index: z.number().int().nullable().describe("For a reference that is a Research ad: its index from the list. Null otherwise."),
    use: z.enum(REFERENCE_USES).nullable().describe("For reference only: remake_for_product keeps its layout and rebuilds it for their product; inspiration borrows the idea. Null otherwise."),
    description: z.string().nullable().describe("For describe in their own words: what they want the picture to show, copied exactly from the OWNER's message. Null otherwise."),
    agreed_suggestion: z.string().nullable().describe("For describe when the owner agreed to a picture BLOT suggested for this ad: Blot's suggestion for it, copied exactly from Blot's message. Null otherwise."),
    change: z.string().nullable().describe("With agreed_suggestion: a change the owner asked for to that picture, copied exactly from the OWNER's message. Null when they took it as it was."),
  })).describe("One entry per concept they gave a source for."),
  rest_generate: z.boolean().describe("True when they said to generate the ones they did not mention (\"generate the rest\")."),
  rethink: z.array(z.number().int()).describe("The ads, by number, whose picture the owner asked Blot to come up with again or still wants to talk through (\"can you come up with a different picture for 2?\"). Not settled, and never in choices. Empty when none."),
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
    } else if (c.source === "describe" && c.agreed_suggestion && blotShowed(transcript, c.agreed_suggestion)) {
      // The change is kept only when it is theirs, and it leads: appended after the suggestion, the
      // drawing kept the suggestion it contradicted (live 2026-10-28, "make 2 a split screen").
      const change = c.change && ownerReallySaid(said, c.change) ? c.change.trim() : "";
      const description = change
        ? `The owner's change, which wins over anything below it: ${change}\nThe picture it changes: ${c.agreed_suggestion.trim()}`
        : c.agreed_suggestion.trim();
      out.set(c.concept_id, { concept_id: c.concept_id, source: "describe", description: description.slice(0, 900) });
    } else if (c.source === "generate") {
      out.set(c.concept_id, { concept_id: c.concept_id, source: "generate" });
    }
  }
  if (object.rest_generate) {
    for (const id of ids) if (!out.has(id)) out.set(id, { concept_id: id, source: "generate" });
  }
  /**
   * ⚠️ AN AD THEY ASKED TO RETHINK IS STILL OPEN (dogfood 2026-10-28). "Can you come up with a
   * different picture for ad 2?" was settled as Blot makes it, from the very picture they had just
   * turned down, and the step went on to the build. It stays open, so Blot suggests a new one.
   */
  for (const id of object.rethink_ids || []) if (ids.has(id)) out.set(id, { concept_id: id, rethink: true });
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
  const rethink_ids = (object.rethink || []).map((ad) => concepts[ad - 1]?.id).filter(Boolean);
  return { ...object, choices, rethink_ids };
}
const sharedLine = (c) => `- ${c.asset_id}${c.name ? ` named "${c.name}"` : ""} (${c.kind === "video_ad" ? "a video" : c.kind === "finished_ad" ? "a finished ad" : "a photo"})${c.shows ? `: ${c.shows}` : ""}`;

export async function extractImageChoices({ transcript, concepts, shared = [], references = [], meter, generate = generateObjectWithFallback }) {
  const prompt = [
    "Read the end of this conversation about a Meta ad campaign. The owner was asked where each ad's picture should come from.",
    `The ads:\n${concepts.map(line).join("\n")}`,
    shared.length ? `Pictures they shared:\n${shared.filter((c) => c?.asset_id).map(sharedLine).join("\n")}` : "They have shared no pictures.",
    references.length ? `Ads from Research they dragged in, by index:\n${references.map((_, i) => `- ${i}`).join("\n")}` : "",
    "Decide from what the OWNER said. A description in their own words is copied from their message exactly.",
    "An ad they asked Blot to come up with a different picture for, or still want to talk through, goes in rethink by number, and nowhere else.",
    `When their last message is the button "${GENERATE_ALL_TEXT}" after Blot suggested pictures, it agrees to Blot's latest suggestion for EVERY ad Blot suggested one for (describe, with agreed_suggestion), and leaves only ads with no suggestion to Blot (generate). Each ad's latest suggestion can be in an earlier Blot message: one reply may have redone ad 1 while ad 2's suggestion stands from the reply before it.`,
    "⚠️ When Blot suggested a picture for an ad and the owner agreed to it (\"these look good\", \"go with those\"), that ad is describe, NOT generate: copy Blot's suggestion for that ad exactly into agreed_suggestion, and any change they asked for, in their words, into change. An ad they changed completely is describe with their own words in description. generate is only for an ad they left to Blot with no picture agreed.",
    "",
    // Blot's picture suggestions run a paragraph per ad, so its messages keep more: cut at 800, the
    // suggestions for the last ads were never seen (live 2026-10-28).
    (transcript || []).slice(-RECENT_MESSAGES).map((m) => `${m.role === "user" ? "OWNER" : "BLOT"}: ${String(m.content || "").slice(0, m.role === "user" ? 800 : 4000)}`).join("\n\n"),
  ].filter(Boolean).join("\n");

  try {
    /**
     * ⚠️ A TALKED-THROUGH ANSWER IS READ BY SONNET (dogfood 2026-10-28). Each ad's agreed picture
     * can sit in a different Blot message, and Haiku dropped the one not in the last reply on 3 of
     * 3 runs of the real transcript; Sonnet 5.5 kept both on 3 of 3. A plain answer stays on Haiku.
     */
    const discussed = (transcript || []).some((m) => m?.role === "user" && saidDiscussImages(m.content));
    const { object } = discussed
      ? await generate("fast", { schema: imageChoicesSchema, prompt, temperature: 0, meter, native: true }, "claude-sonnet-5")
      : await generate("fast", { schema: imageChoicesSchema, prompt, temperature: 0, meter }, "claude-haiku");
    return verifyImageChoices(byListNumber(object, concepts), { concepts, shared, references, transcript });
  } catch (err) {
    console.error("[extractImageChoices] failed:", err?.message || err);
    return null;
  }
}
