/**
 * propose_creative tool — generates the creative AND surfaces it on the approval card.
 *
 * The approval card is the ONE surface for a refresh creative: it carries the image, the copy
 * (primary text, headline, description, CTA), the learning-reset warning, and Approve. Blot does
 * NOT use generate_ad here (that shows a generic save-to-library image card) and does NOT describe
 * copy in prose — everything lives on the card.
 *
 * Two paths:
 *   - GENERATE: pass product_image_urls + image_prompt to build a fresh image (first creative, or an
 *     image change). Reuses the shared generateAdImage core.
 *   - REUSE: pass reuse_image_id (a prior generated image's id) to keep the same image and only change
 *     the copy. The id is short, so the model never echoes a long signed URL (the tool_use 400 trap).
 *
 * Each call emits a fresh card; an earlier card for the same ad set disables its Approve
 * (computeSupersededCreativeCardIds). On approval the execute route adds the ad to the ad set.
 * Per feedback_no_hard_blocks the learning-reset is a WARNING, never a block.
 */

import { tool } from "ai";
import { z } from "zod";
import { chatGeneratedPrefix } from "@/services/assets/persistGeneratedImage";
import { generateAdImage } from "@/lib/ai/agents/blot/imageTools/generateAdImage";

const SIGNED_TTL = 60 * 60 * 24 * 30; // 30 days — the card may sit before the owner approves

// Resolve a prior generated image id → URL for the REUSE (copy-only) path. Storage is written
// synchronously at generation, so it's findable in the same turn (the envelope id is the filename).
async function resolveGeneratedImageUrl(supabase, userId, conversationId, imageId) {
  if (!supabase || !conversationId || !imageId) return null;
  if (userId) {
    const prefix = chatGeneratedPrefix(userId, conversationId);
    const { data: files } = await supabase.storage.from("assets").list(prefix, { limit: 1000 });
    const file = (files || []).find((f) => f.name.startsWith(imageId));
    if (file) {
      const { data: signed } = await supabase.storage.from("assets").createSignedUrl(`${prefix}/${file.name}`, SIGNED_TTL);
      if (signed?.signedUrl) return signed.signedUrl;
    }
  }
  const { data } = await supabase
    .from("chat_messages").select("metadata")
    .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(30);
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
      "Generate the refresh creative AND surface it on the approval card — the deliverable once the " +
      "owner has agreed on the direction. The card carries the image and the full copy; do NOT use " +
      "generate_ad and do NOT write the copy in prose. To make a fresh image (the first creative or an " +
      "image change), pass product_image_urls + image_prompt. To change ONLY the copy, pass " +
      "reuse_image_id (the prior creative's id) to keep the same image. Each call shows a new card and " +
      "disables the previous one. Adding the ad RESTARTS the ad set's learning phase (warned on the card).",
    inputSchema: z.object({
      ad_set_id: z.string().describe("Meta ad set ID to add the creative to (the recommended entity)"),
      ad_set_name: z.string().describe("Ad set name, for the card"),
      product_image_urls: z.array(z.string().url()).optional().describe(
        "Product / @-mentioned image URLs to build the ad image around. Required when generating a new image.",
      ),
      product_ids: z.array(z.string()).optional().describe("Catalog ids aligned with product_image_urls, for grounding"),
      image_prompt: z.string().optional().describe(
        "The scene / direction for the image. Provide to generate a new image (first creative or an image change); omit for a copy-only change.",
      ),
      reuse_image_id: z.string().optional().describe(
        "A prior creative's image id (from this tool's previous result) — pass to keep the same image and change only the copy.",
      ),
      message: z.string().min(1).describe("Primary text (the body copy above the image)"),
      headline: z.string().min(1).describe("Headline — also rendered into the image"),
      description: z.string().optional().describe("Optional supporting line under the headline"),
      cta_type: z.string().optional().describe("Meta CTA, e.g. LEARN_MORE, SHOP_NOW, SIGN_UP, GET_OFFER"),
      link: z.string().optional().describe("Destination URL — match the campaign's landing page from context"),
      reason: z.string().min(10).describe("Why this creative direction, grounded in what's fatiguing or winning"),
    }),
    execute: async ({ ad_set_id, ad_set_name, product_image_urls, product_ids, image_prompt, reuse_image_id, message, headline, description, cta_type, link, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({ error: "Open a campaign first — adding a creative requires a campaign in context." });
      }

      let image_url;
      let image_id;
      if (reuse_image_id) {
        image_url = await resolveGeneratedImageUrl(supabase, userId, conversationId, reuse_image_id);
        image_id = reuse_image_id;
        if (!image_url) {
          return JSON.stringify({ error: "Couldn't find that image to reuse — generate one first, then change the copy." });
        }
      } else {
        if (!image_prompt || !product_image_urls?.length) {
          return JSON.stringify({ error: "To make the creative I need the product image(s) and a direction for the scene." });
        }
        const gen = await generateAdImage(context, { productImageUrls: product_image_urls, productIds: product_ids, prompt: image_prompt, headline });
        if (!gen.ok) return JSON.stringify({ error: gen.error, suggestion: gen.suggestion });
        image_url = gen.entry.url;
        image_id = gen.entry.id;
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
      // generated_image_id lets the model reuse this exact image for a copy-only tweak next turn.
      return JSON.stringify({ pending_action: pendingAction, generated_image_id: image_id });
    },
  });
}
