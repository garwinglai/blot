/**
 * What the owner has already provided for this campaign's ads, read out of the conversation.
 *
 * ⚠️ OWNER CALL 2026-09-29: NEVER ASK FOR WHAT THEY ALREADY GAVE. An owner who tagged three ads
 * in their first message, said "copy this one" about a reference an hour ago, or described the
 * picture they want, has answered the images question before it was asked, the same way a
 * budget named up front skips the budget question. So before the question is put, and again on
 * every answer to it, this reads what they provided: a picture to run as it is, a picture or
 * Research ad to copy (its layout, or just its idea), or a picture described in words.
 *
 * A fast model, like every step reader here, and nothing it returns is trusted on its own
 * (`verifyProvided`): a picture must be one they really shared, a reference must exist, and a
 * description must be the owner's own words.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { ownerWords, ownerReallySaid } from "@/lib/ai/agents/blot/simple/ownerQuote";

const RECENT_MESSAGES = 24;
const MAX_ITEMS = 12;

export const providedSchema = z.object({
  items: z.array(z.object({
    source: z.enum(["own_ad", "reference", "describe"]).describe(
      "own_ad: a picture of theirs to run as it is. reference: a picture or Research ad to copy for their product. describe: a picture they described in words.",
    ),
    asset_id: z.string().nullable().describe("For own_ad or a shared-picture reference: its id, copied exactly from the list. Null otherwise."),
    reference_index: z.number().int().nullable().describe("For a reference that is a Research ad: its index from the list. Null otherwise."),
    use: z.enum(["remake_for_product", "inspiration"]).nullable().describe("For reference: remake_for_product keeps its layout and rebuilds it for their product, inspiration borrows the idea. Null otherwise."),
    description: z.string().nullable().describe("For describe: what the picture should show, copied exactly from their message. Null otherwise."),
  })).describe("One entry per ad they provided. Empty when they provided none."),
});

/** Their words to look for, cheaply, before paying for a read of the whole conversation. */
export const PICTURE_WORDS = /\b(image|images|photo|photos|picture|pictures|pic|pics|video|videos|creative|creatives|reference|references|copy (this|that|it)|like (this|that) one|ad (showing|with)|showing|as.is)\b/i;

/**
 * What survives: pictures they really shared, references that exist, descriptions in their own
 * words, one item per picture. Pure.
 */
export function verifyProvided(object, { shared = [], references = [], transcript = [] } = {}) {
  const assets = new Map((shared || []).filter((c) => c?.asset_id).map((c) => [c.asset_id, c]));
  const said = ownerWords(transcript);
  const out = new Map();
  let described = 0;
  for (const i of object?.items || []) {
    if (out.size >= MAX_ITEMS) break;
    const asset = i?.asset_id ? assets.get(i.asset_id) : null;
    if (i?.source === "own_ad" && asset) {
      out.set(asset.asset_id, { key: asset.asset_id, source: "own_ad", asset_id: asset.asset_id });
    } else if (i?.source === "reference" && asset) {
      // No image model recreates a clip, so a video can only ever run as it is.
      out.set(asset.asset_id, asset.kind === "video_ad"
        ? { key: asset.asset_id, source: "own_ad", asset_id: asset.asset_id }
        : { key: asset.asset_id, source: "reference", asset_id: asset.asset_id, reference_index: null, use: i.use || "inspiration" });
    } else if (i?.source === "reference" && Number.isInteger(i.reference_index) && i.reference_index >= 0 && i.reference_index < references.length) {
      const key = `ref-${i.reference_index}`;
      out.set(key, { key, source: "reference", asset_id: null, reference_index: i.reference_index, use: i.use || "inspiration" });
    } else if (i?.source === "describe" && i.description && ownerReallySaid(said, i.description)) {
      described += 1;
      const key = `desc-${described}`;
      out.set(key, { key, source: "describe", description: i.description.trim().slice(0, 600) });
    }
  }
  return [...out.values()];
}

const sharedLine = (c) => `- ${c.asset_id}${c.name ? ` named "${c.name}"` : ""} (${c.kind === "video_ad" ? "a video" : c.kind === "finished_ad" ? "a finished ad" : "a photo"})${c.shows ? `: ${c.shows}` : ""}`;

/**
 * @returns {Promise<object[]>} the items they provided, or [] when none (or the read failed,
 *   which then costs one question rather than the turn).
 */
export async function readProvided({ transcript, shared = [], references = [], meter, generate = generateObjectWithFallback }) {
  const prompt = [
    "Read this conversation between an advertiser (OWNER) and Blot, who is about to build their Meta ad campaign.",
    "List every ad the OWNER has provided for this campaign: a picture of theirs they want run as it is, a picture or Research ad they want copied for their product (its layout, or just its idea), or a picture they described in words.",
    "A product photo they shared only so Blot knows what the product looks like is NOT an ad. A picture of theirs they just shared with no word on it, when it is a finished ad, IS one to run as it is. Only what the OWNER said counts, never what Blot suggested.",
    shared.length ? `Pictures they shared:\n${shared.filter((c) => c?.asset_id).map(sharedLine).join("\n")}` : "They have shared no pictures.",
    references.length ? `Ads from Research they dragged in, by index:\n${references.map((_, i) => `- ${i}`).join("\n")}` : "",
    "",
    (transcript || []).slice(-RECENT_MESSAGES).map((m) => `${m.role === "user" ? "OWNER" : "BLOT"}: ${String(m.content || "").slice(0, 800)}`).join("\n\n"),
  ].filter(Boolean).join("\n");

  try {
    const { object } = await generate("fast", { schema: providedSchema, prompt, temperature: 0, meter }, "claude-haiku");
    return verifyProvided(object, { shared, references, transcript });
  } catch (err) {
    console.error("[readProvided] failed:", err?.message || err);
    return [];
  }
}
