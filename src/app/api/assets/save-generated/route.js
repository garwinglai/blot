/**
 * POST /api/assets/save-generated
 *
 * Persists an AI-generated image from a chat_messages.metadata.generated_images
 * envelope entry into the assets library. Steps:
 *   1. Fetch the image from the provided URL (one of: fal CDN, supabase
 *      storage signed URL, etc.)
 *   2. Upload the binary into Supabase Storage under the user's prefix
 *   3. Insert an `assets` row with the storage_path + metadata
 *   4. Update the source chat_messages row to set the matching
 *      generated_images[entry_id].saved_to_asset_id
 *
 * Body:
 *   {
 *     message_id:        uuid,       // chat_messages.id holding the envelope
 *     entry_id:          string,     // generated_images[].id to save
 *     url:               string,     // fall-back if entry is missing locally
 *     derivation_type:   string,
 *     source_asset_id?:  string|null,
 *     file_name?:        string,
 *     asset_category?:   string,     // optional taxonomy hint
 *   }
 *
 * Returns:
 *   { success: true, asset: { id, url, ... } }
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { saveImageUrlToAssets } from "@/services/assets/saveImageUrlToAssets";
import {
  markEntrySaved,
  validateGeneratedImages,
} from "@/lib/ai/shared/generatedImagesEnvelope";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const {
      message_id,
      entry_id,
      url,
      derivation_type,
      source_asset_id = null,
      file_name = null,
      asset_category = null,
      width = null,
      height = null,
    } = body || {};

    if (!message_id || !UUID_PATTERN.test(message_id)) {
      return NextResponse.json({ error: "Invalid message_id" }, { status: 400 });
    }
    if (!entry_id || typeof entry_id !== "string") {
      return NextResponse.json({ error: "Invalid entry_id" }, { status: 400 });
    }
    if (!url || typeof url !== "string" || !/^https?:\/\//.test(url)) {
      return NextResponse.json({ error: "Invalid url" }, { status: 400 });
    }
    if (source_asset_id != null && !UUID_PATTERN.test(source_asset_id)) {
      return NextResponse.json({ error: "Invalid source_asset_id" }, { status: 400 });
    }

    // ── Load the source chat message + verify ownership via the conversation
    const { data: message, error: msgErr } = await supabase
      .from("chat_messages")
      .select("id, conversation_id, metadata")
      .eq("id", message_id)
      .maybeSingle();

    if (msgErr) {
      console.error("[save-generated] message lookup:", msgErr.message);
      return NextResponse.json({ error: msgErr.message }, { status: 500 });
    }
    if (!message) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    // RLS on conversations enforces user ownership; we just need to know the
    // conversation exists for this user. Doing an explicit check returns a
    // cleaner 403 vs an empty join.
    const { data: convo, error: convoErr } = await supabase
      .from("conversations")
      .select("id, user_id")
      .eq("id", message.conversation_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (convoErr || !convo) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Defensive shape check on the existing envelope (don't trust DB)
    const generatedImages = message.metadata?.generated_images || [];
    const v = validateGeneratedImages(generatedImages);
    if (!v.valid) {
      console.warn("[save-generated] invalid envelope on message", message_id, v.errors);
    }
    const entry = generatedImages.find((e) => e?.id === entry_id);
    if (!entry) {
      return NextResponse.json(
        { error: "Envelope entry not found on message" },
        { status: 404 },
      );
    }
    if (entry.saved_to_asset_id) {
      // Idempotent: return the existing asset.
      const { data: existing } = await supabase
        .from("assets")
        .select("*")
        .eq("id", entry.saved_to_asset_id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (existing) {
        return NextResponse.json({ success: true, asset: existing, alreadySaved: true });
      }
      // Fall through to re-save if the asset row was deleted.
    }

    // ── Fetch → Storage → assets row (shared with the use-creative variant path).
    //    Pass through any pixel dimensions the caller captured at generation
    //    time so the asset records its native resolution + aspect ratio.
    let asset;
    try {
      asset = await saveImageUrlToAssets({
        supabase,
        userId: user.id,
        url,
        derivationType: derivation_type,
        width,
        height,
        fileName: file_name,
        assetCategory: asset_category,
        // The envelope recorded what this image was generated from; carry it onto
        // the asset so the prompt reads back everywhere, not just in chat.
        generationPrompt: entry.prompt || null,
        generationSourceAssetId: entry.source_asset_id || null,
      });
    } catch (saveErr) {
      console.error("[save-generated] save asset:", saveErr.message);
      return NextResponse.json(
        { error: saveErr.message || "Failed to save asset" },
        { status: saveErr.status || 500 },
      );
    }

    // ── Update chat_messages.metadata.generated_images[entry_id].saved_to_asset_id
    const updatedGeneratedImages = markEntrySaved(generatedImages, entry_id, asset.id);
    const nextMetadata = {
      ...(message.metadata || {}),
      generated_images: updatedGeneratedImages,
    };
    const { error: updateMsgErr } = await supabase
      .from("chat_messages")
      .update({ metadata: nextMetadata })
      .eq("id", message_id);
    if (updateMsgErr) {
      // Non-fatal: the asset row is saved. Surface a warning, return success
      // with a flag so the UI can re-fetch the message and reconcile.
      console.warn("[save-generated] envelope update failed:", updateMsgErr.message);
      return NextResponse.json({
        success: true,
        asset,
        envelopeUpdateFailed: true,
      });
    }

    return NextResponse.json({ success: true, asset });
  } catch (err) {
    console.error("[save-generated] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to save generated image" },
      { status: 500 },
    );
  }
}
