/**
 * Shared tail for every image tool: take a freshly-produced image URL, persist
 * it durably (conversation-scoped), and return a ready envelope entry.
 *
 * Keeps editImage / removeBackground / upscaleImage / generateAd from each
 * re-implementing persist + envelope construction. The tool wraps the returned
 * entry in `{ generated_images: [entry] }` — the shape chatStreamUnified lifts
 * onto messageMetadata.generated_images.
 *
 * If durable persist fails, we fall back to the raw (ephemeral) source URL so
 * the user still sees their image this turn — degraded (may break on reload),
 * not broken. Logged, not silent.
 *
 * @param {Object} args
 * @param {Object} args.ctx — tool context ({ supabase, userId, conversationId })
 * @param {string} args.sourceUrl — the model's result URL
 * @param {string} args.derivationType — envelope derivation_type
 * @param {string|null} [args.prompt]
 * @param {string|null} [args.sourceAssetId]
 * @param {Object|null} [args.creativeContext] — creative-phase only; carries the
 *   angle + copy this image was generated with so the card can render
 *   "Use this creative" and bind a whole ad box in one click. See
 *   generatedImagesEnvelope CREATIVE CONTEXT.
 * @returns {Promise<Object>} a generatedImagesEnvelope entry
 */

import { randomUUID } from "crypto";
import { makeGeneratedImage } from "@/lib/ai/shared/generatedImagesEnvelope";
import { persistGeneratedImage } from "@/services/assets/persistGeneratedImage";
import { resolveImageCreativeContext } from "./resolveCreativeContext";

export async function emitGeneratedImage({ ctx, sourceUrl, derivationType, prompt = null, sourceAssetId = null, creativeContext = null, sourceImageUrl = null, width = null, height = null }) {
  const id = randomUUID();
  const { supabase, userId, conversationId } = ctx;

  let url = sourceUrl;
  if (supabase && userId && conversationId) {
    const persisted = await persistGeneratedImage({
      supabase, userId, conversationId, id, sourceUrl, derivationType,
    });
    if (persisted?.url) {
      url = persisted.url;
    } else {
      console.warn(`[emitGeneratedImage] persist failed for ${derivationType}; using ephemeral URL`);
    }
  }

  // During the creative phase, every Blot-generated image is a usable creative.
  // generate_creative passes an explicit context (with copy + angle); the generic
  // image tools don't, so synthesize a minimal one from ctx (plan + target box)
  // so their cards still render "Use creative for Ad N". Pass sourceImageUrl (the
  // original image an edit acts on) so the result inherits the SAME ad box it was
  // built for instead of resetting to Ad 1. Null outside the phase.
  const resolvedContext = creativeContext || (await resolveImageCreativeContext(ctx, sourceImageUrl));

  return makeGeneratedImage({
    id,
    url,
    derivation_type: derivationType,
    source_asset_id: sourceAssetId,
    width,
    height,
    prompt,
    creative_context: resolvedContext,
  });
}
