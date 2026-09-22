/**
 * Read out of the conversation what the owner wants done with each picture they shared.
 *
 * ⚠️ THIS RUNS ON THE SERVER BEFORE THE TURN'S PROMPT IS BUILT, AND THAT IS THE WHOLE
 * POINT. It began life as a chat tool, and live 2026-09-21 the owner answered "run as is"
 * and got back "Writing those now." followed by nothing. The phase is resolved once, at
 * the top of a turn: a tool that closes the step runs after the tool set is already
 * fixed, so the step closed and the turn had no way to write the ads. Every other step in
 * this flow closes here, before the prompt exists, which is why every other step moves on
 * in the same turn the owner answers.
 *
 * ⚠️ IT ALSO RUNS ON THE TURN THE QUESTIONS CLOSE, so an owner who said what a picture was
 * for in their very first message is never asked again. That is the "don't ask if they
 * already told you" rule, and it cannot work from inside the step it would skip.
 *
 * A fast, non-reasoning model, because the owner is waiting. Nothing it returns is
 * trusted on its own: `verifyCreativeUses` drops anything that does not name a picture
 * they actually shared, and forces a video to the one use a video can have.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { CREATIVE_USES } from "./creativesRecord";

const RECENT_MESSAGES = 12;

export const creativeUsesSchema = z.object({
  answered: z.boolean().describe("True only when the owner has actually said what to do with their pictures, or that they have none to use. False when they have not been asked yet, or said something else."),
  has_nothing: z.boolean().describe("True when they said they have nothing they want used."),
  choices: z.array(z.object({
    asset_id: z.string().describe("The id of one picture they shared, copied exactly from the list."),
    use: z.enum(CREATIVE_USES).describe("run_as_is: run that finished ad untouched. remake_for_product: keep its idea and layout, rebuild it around their own product and brand. inspiration: a new picture that borrows the idea only."),
    quote: z.string().describe("The owner's own words this was read from, copied exactly from their message."),
  })).describe("One entry per picture they decided about. Empty when they have not decided, or have nothing."),
});

/**
 * What survives: choices about pictures they really shared, one use each, and a video
 * forced to the only thing a video can do. Pure.
 *
 * Returns null when there is nothing to record, which leaves the step open rather than
 * closing it on a guess — the difference between "they have nothing" (a real answer, an
 * empty list) and "they have not answered yet" (null) is the whole state machine.
 */
export function verifyCreativeUses(object, shared = []) {
  if (!object?.answered) return null;
  const available = new Map((shared || []).filter((c) => c?.asset_id).map((c) => [c.asset_id, c]));
  if (object.has_nothing) return [];

  const seen = new Set();
  const images = [];
  for (const choice of object.choices || []) {
    const found = available.get(choice?.asset_id);
    if (!found || seen.has(choice.asset_id)) continue;
    seen.add(choice.asset_id);
    images.push({
      asset_id: choice.asset_id,
      // ⚠️ NO IMAGE MODEL RECREATES A CLIP. applyAssetMapping forces a video to drop_in
      // whatever this says, so recording anything else would promise an ad that cannot be
      // made and the owner would find out when it arrived unchanged.
      use: found.kind === "video_ad" && choice.use !== "run_as_is" ? "run_as_is" : choice.use,
      note: typeof choice.quote === "string" && choice.quote.trim() ? choice.quote.trim().slice(0, 300) : null,
    });
  }
  // Answered, but nothing usable came back: not an answer.
  return images.length ? images : null;
}

function renderShared(shared) {
  return (shared || []).filter((c) => c?.asset_id).map((c) => {
    const what = [c.shows, c.argues].filter(Boolean).join("; ");
    return `- ${c.asset_id} (${c.kind === "video_ad" ? "a video" : c.kind === "finished_ad" ? "a finished ad" : "a photo"})${what ? `: ${what}` : ""}`;
  }).join("\n");
}

function renderTranscript(transcript) {
  return (transcript || []).slice(-RECENT_MESSAGES)
    .map((m) => `${m.role === "user" ? "OWNER" : "BLOT"}: ${String(m.content || "").slice(0, 800)}`)
    .join("\n\n");
}

export async function extractCreativeUses({ transcript, shared = [], meter, generate = generateObjectWithFallback }) {
  const list = renderShared(shared);
  const prompt = [
    "Read this conversation about a Meta ad campaign.",
    list
      ? `The owner has shared these pictures:\n${list}\n\nWork out what they have said should happen to each one.`
      : "The owner has shared no pictures. Work out only whether they have said they have nothing to use.",
    "Read ONLY what the OWNER said. Quotes must be copied from their messages exactly.",
    "answered is false unless they really decided — a question of their own, or a message about something else, is not an answer.",
    "",
    renderTranscript(transcript),
  ].join("\n");

  try {
    const { object } = await generate("fast", { schema: creativeUsesSchema, prompt, temperature: 0, meter }, "claude-haiku");
    return verifyCreativeUses(object, shared);
  } catch (err) {
    console.error("[extractCreativeUses] failed:", err?.message || err);
    // A failed read leaves the step open, so the owner is asked rather than built for.
    return null;
  }
}
