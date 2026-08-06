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
 * @param {string|null} [args.prompt] — the USER-facing direction, shown on the
 *   chat card. Not necessarily what the model was sent.
 * @param {string|null} [args.generationPrompt] — the literal instruction handed
 *   to the image model, recorded on the saved asset. Defaults to `prompt`.
 *   Worth passing separately wherever the two differ: replicate_ad's `prompt` is
 *   an optional user tweak that is usually EMPTY, so the assembled replication
 *   instruction was recorded nowhere and diagnosing a bad replication meant
 *   inferring which fidelity ran from the pixels. The build path has always
 *   recorded its real instruction; this brings the chat path level.
 * @param {string|null} [args.sourceAssetId]
 * @param {boolean} [args.autoSaveToLibrary] — save the result into the assets
 *   library immediately and register it as a shared asset for this conversation.
 *   The chat AD-IMAGE tools pass true: an image that only exists as a chat entry
 *   has no asset id, and asset_mapping can only bind library UUIDs — so
 *   build_campaign silently dropped every reference Blot made in chat and
 *   generated a second, different image for that ad. Saving on creation means a
 *   reference the owner approved is always bindable. Off by default; the
 *   creative phase leaves its cards unsaved until "Use this creative".
 * @param {Object|null} [args.creativeContext] — creative-phase only; carries the
 *   angle + copy this image was generated with so the card can render
 *   "Use this creative" and bind a whole ad box in one click. See
 *   generatedImagesEnvelope CREATIVE CONTEXT.
 * @returns {Promise<Object>} a generatedImagesEnvelope entry
 */

import { randomUUID } from "crypto";
import { makeGeneratedImage } from "@/lib/ai/shared/generatedImagesEnvelope";
import { persistGeneratedImage } from "@/services/assets/persistGeneratedImage";
import { saveImageUrlToAssets } from "@/services/assets/saveImageUrlToAssets";
import { persistSharedAssetIds } from "@/lib/ai/agents/blot/stateHelpers/persistSharedAssetIds";
import { resolveImageCreativeContext } from "./resolveCreativeContext";

export async function emitGeneratedImage({ ctx, sourceUrl, derivationType, prompt = null, generationPrompt = null, sourceAssetId = null, creativeContext = null, sourceImageUrl = null, width = null, height = null, autoSaveToLibrary = false }) {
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

  // Land it in the library + this conversation's shared set, so a later
  // build_campaign can bind it by asset id like any image the user shared.
  // Best-effort on BOTH steps: an image the owner can see beats a failed turn,
  // and a missed registration only costs the old (silent-drop) behavior.
  let savedAssetId = null;
  if (autoSaveToLibrary && supabase && userId && url) {
    try {
      const asset = await saveImageUrlToAssets({
        supabase,
        userId,
        url,
        derivationType,
        generationPrompt: generationPrompt || prompt || null,
        generationSourceAssetId: sourceAssetId || null,
      });
      savedAssetId = asset?.id || null;
    } catch (err) {
      console.warn("[emitGeneratedImage] auto-save failed:", err?.message);
    }
    if (savedAssetId && conversationId) {
      try {
        await persistSharedAssetIds({
          supabase,
          userId,
          conversationId,
          conversation: ctx.conversation || null,
          assetIds: [savedAssetId],
        });
      } catch (err) {
        console.warn("[emitGeneratedImage] shared-asset registration failed:", err?.message);
      }
    }
  }

  return makeGeneratedImage({
    id,
    url,
    derivation_type: derivationType,
    source_asset_id: sourceAssetId,
    width,
    height,
    prompt,
    creative_context: resolvedContext,
    saved_to_asset_id: savedAssetId,
  });
}
