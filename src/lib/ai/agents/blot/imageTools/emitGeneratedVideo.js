/**
 * Shared tail for reel generation: take a freshly-produced clip URL, persist it
 * durably (conversation-scoped, in the videos bucket), and return an envelope
 * entry. The video parallel of emitGeneratedImage.
 *
 * If durable persist fails, falls back to the raw (ephemeral) Fal URL so the
 * user still sees the clip this turn — degraded, not broken.
 *
 * @param {Object} args
 * @param {Object} args.ctx — { supabase, userId, conversationId }
 * @param {string} args.sourceUrl — the model's result URL
 * @param {Buffer} [args.buffer] — the bytes to store, when the clip was composed by us.
 *   ⚠️ REQUIRED FOR A CLIP WITH WORDS ON IT. The text is burned after the model returns, so the
 *   composed clip exists only as local bytes while `sourceUrl` still points at Fal's ORIGINAL,
 *   wordless render. Without this the persist re-downloads that original and the words are
 *   silently thrown away — which live 2026-08-13 produced a chat clip with no text while the
 *   swept clip for the same shot had it, so whether an ad had words depended on how busy Fal was.
 * @param {string|null} [args.prompt]
 * @param {string|null} [args.sourceAssetId]
 * @returns {Promise<Object>} a generatedVideosEnvelope entry
 */

import { randomUUID } from "crypto";
import { makeGeneratedVideo } from "@/lib/ai/shared/generatedVideosEnvelope";
import { persistGeneratedVideo } from "@/services/assets/persistGeneratedVideo";

export async function emitGeneratedVideo({ ctx, sourceUrl, buffer = null, prompt = null, sourceAssetId = null }) {
  const id = randomUUID();
  const { supabase, userId, conversationId } = ctx;

  let url = sourceUrl;
  if (supabase && userId && conversationId) {
    const persisted = await persistGeneratedVideo({ supabase, userId, conversationId, id, sourceUrl, buffer });
    if (persisted?.url) {
      url = persisted.url;
    } else {
      console.warn("[emitGeneratedVideo] persist failed; using ephemeral URL");
    }
  }

  return makeGeneratedVideo({ id, url, derivation_type: "reel", source_asset_id: sourceAssetId, prompt });
}
