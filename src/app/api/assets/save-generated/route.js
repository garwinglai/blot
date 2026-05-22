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
import { sanitizeFilename, getUniqueFilename } from "@/lib/utils/filename";
import {
  markEntrySaved,
  validateGeneratedImages,
} from "@/lib/ai/shared/generatedImagesEnvelope";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FETCH_BYTES = 15 * 1024 * 1024; // 15MB ceiling — matches upload limit + headroom

const ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

function _inferExtension(mimeType) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/gif") return "gif";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

function _defaultFilename(derivation_type, ext) {
  const ts = Date.now();
  const prefix = derivation_type || "generated";
  return `${prefix}_${ts}.${ext}`;
}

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

    // ── Fetch the image from the source URL
    const fetchRes = await fetch(url);
    if (!fetchRes.ok) {
      return NextResponse.json(
        { error: `Source fetch failed: ${fetchRes.status}` },
        { status: 502 },
      );
    }
    const mimeType = fetchRes.headers.get("content-type")?.split(";")[0] || "image/jpeg";
    if (!ALLOWED_MIMES.has(mimeType)) {
      return NextResponse.json(
        { error: `Unsupported mime type: ${mimeType}` },
        { status: 415 },
      );
    }
    const contentLengthHeader = Number(fetchRes.headers.get("content-length") || "0");
    if (contentLengthHeader > MAX_FETCH_BYTES) {
      return NextResponse.json(
        { error: `Source image exceeds ${MAX_FETCH_BYTES} bytes` },
        { status: 413 },
      );
    }

    const arrayBuffer = await fetchRes.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_FETCH_BYTES) {
      return NextResponse.json(
        { error: `Source image exceeds ${MAX_FETCH_BYTES} bytes (post-fetch)` },
        { status: 413 },
      );
    }
    const buffer = Buffer.from(arrayBuffer);

    // ── Upload to Storage
    const ext = _inferExtension(mimeType);
    const desired = file_name ? sanitizeFilename(file_name) : _defaultFilename(derivation_type, ext);
    const { filename: uniqueName } = await getUniqueFilename(supabase, user.id, desired);
    const storagePath = `${user.id}/${Date.now()}_${uniqueName}`;

    const { error: uploadErr } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });
    if (uploadErr) {
      console.error("[save-generated] storage upload:", uploadErr.message);
      return NextResponse.json({ error: "Storage upload failed" }, { status: 500 });
    }

    const { data: signedUrlData, error: signErr } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000);
    if (signErr) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[save-generated] sign url:", signErr.message);
      return NextResponse.json({ error: "Failed to sign URL" }, { status: 500 });
    }

    // ── Insert assets row
    const { data: asset, error: insertErr } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        file_name: uniqueName,
        file_type: "image",
        file_size: buffer.byteLength,
        storage_path: storagePath,
        mime_type: mimeType,
        source_url: signedUrlData.signedUrl,
        description: derivation_type ? `AI-generated (${derivation_type})` : "AI-generated",
        ...(asset_category && { asset_category }),
      })
      .select()
      .single();

    if (insertErr) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[save-generated] db insert:", insertErr.message);
      return NextResponse.json({ error: "Failed to save asset row" }, { status: 500 });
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
        asset: { ...asset, url: signedUrlData.signedUrl },
        envelopeUpdateFailed: true,
      });
    }

    return NextResponse.json({
      success: true,
      asset: { ...asset, url: signedUrlData.signedUrl },
    });
  } catch (err) {
    console.error("[save-generated] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to save generated image" },
      { status: 500 },
    );
  }
}
