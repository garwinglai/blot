/**
 * propose_creative tool — the COMMIT step of the creative-refresh flow.
 *
 * After Blot brainstorms a direction, generates an image (generate_ad), and writes copy, it calls
 * this to surface the CreativeApprovalCard. On approval the shared execute route adds the creative
 * to the live ad set (addCreativeToAdSet).
 *
 * Image is referenced by its short envelope id (from generate_ad's result), NOT its URL — the URL
 * is resolved server-side from the conversation's generated images, so the model never echoes a
 * long signed URL through tool JSON (the tool_use.input 400 trap).
 *
 * Per feedback_no_hard_blocks: the learning-reset is a WARNING on the card, never a block.
 */

import { tool } from "ai";
import { z } from "zod";
import { chatGeneratedPrefix } from "@/services/assets/persistGeneratedImage";

const SIGNED_TTL = 60 * 60 * 24 * 30; // 30 days — the card may sit before the owner approves

async function resolveGeneratedImageUrl(supabase, userId, conversationId, imageId) {
  if (!supabase || !conversationId || !imageId) return null;

  // PRIMARY — storage. generate_ad uploads the image to storage SYNCHRONOUSLY
  // (persistGeneratedImage), but the assistant message that carries its
  // generated_images metadata isn't saved until the END of the turn. Blot generates
  // and proposes in the SAME turn, so a chat_messages scan can't see the image yet —
  // the storage object can. The envelope id is the filename.
  if (userId) {
    const prefix = chatGeneratedPrefix(userId, conversationId);
    const { data: files } = await supabase.storage.from("assets").list(prefix, { limit: 1000 });
    const file = (files || []).find((f) => f.name.startsWith(imageId));
    if (file) {
      const { data: signed } = await supabase.storage
        .from("assets")
        .createSignedUrl(`${prefix}/${file.name}`, SIGNED_TTL);
      if (signed?.signedUrl) return signed.signedUrl;
    }
  }

  // FALLBACK — a prior-turn image whose storage upload failed holds an ephemeral URL
  // in the message metadata. Rare, but covers the degraded path.
  const { data } = await supabase
    .from("chat_messages")
    .select("metadata")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(30);
  for (const m of data || []) {
    const hit = (m.metadata?.generated_images || []).find((g) => g.id === imageId);
    if (hit?.url) return hit.url;
  }
  return null;
}

export function createProposeCreativeTool(context) {
  const { hasCampaignContext, supabase, userId, conversationId } = context || {};

  return tool({
    description:
      "Surface the creative for approval — the LAST step of a refresh, after you've brainstormed a " +
      "direction, generated the image with generate_ad, and written the copy. Pass the generated " +
      "image's id (from generate_ad's result, NOT its URL), the ad set to add it to (the recommended " +
      "entity), and the copy. This opens an approval card; on approval the creative is added to the " +
      "live ad set. Adding a fresh ad RESTARTS the ad set's learning phase (warned on the card).",
    inputSchema: z.object({
      ad_set_id: z.string().describe("Meta ad set ID to add the creative to (the recommended entity)"),
      ad_set_name: z.string().describe("Ad set name, for the card"),
      image_id: z.string().describe("The generated image's id from generate_ad's result (an envelope id, not a URL)"),
      message: z.string().min(1).describe("Primary text (the body copy above the image)"),
      headline: z.string().min(1).describe("Headline (the bold line under the image)"),
      description: z.string().optional().describe("Optional supporting line under the headline"),
      cta_type: z.string().optional().describe("Meta CTA, e.g. LEARN_MORE, SHOP_NOW, SIGN_UP, GET_OFFER"),
      link: z.string().optional().describe("Destination URL — match the campaign's landing page from context"),
      reason: z.string().min(10).describe("Why this creative direction, grounded in what's fatiguing or winning"),
    }),
    execute: async ({ ad_set_id, ad_set_name, image_id, message, headline, description, cta_type, link, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({ error: "Open a campaign first — adding a creative requires a campaign in context." });
      }
      const image_url = await resolveGeneratedImageUrl(supabase, userId, conversationId, image_id);
      if (!image_url) {
        return JSON.stringify({
          error: "I couldn't find that generated image. Generate the creative with generate_ad first, then propose it.",
        });
      }

      const warnings = [
        {
          headline: "This restarts Meta's learning phase.",
          text: "Adding a fresh ad to a live ad set is a significant edit, so the ad set re-learns — it must re-earn about 50 conversions over 7 days, and delivery is rougher until it does. Worth it when the current creative is fatiguing.",
          source: "meta_documented",
          sources_cited: ["Meta Help Center — Significant edits and learning phase"],
        },
      ];

      const pendingAction = {
        action: "add_creative",
        payload: {
          action_type: "add_creative",
          entity_type: "adset",
          entity_id: ad_set_id,
          entity_name: ad_set_name,
          image_url,
          message,
          headline,
          ...(description && { description }),
          ...(cta_type && { cta_type }),
          ...(link && { link }),
          reason,
          warnings,
          is_proactive: false,
        },
        reason,
      };
      return JSON.stringify({ pending_action: pendingAction });
    },
  });
}
