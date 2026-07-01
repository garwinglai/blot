/**
 * POST /api/assets/save-generated-video
 *
 * Promotes a generated reel clip (a chat_messages.metadata.generated_videos
 * envelope entry) into the permanent asset library. The video parallel of
 * save-generated:
 *   1. Fetch the clip from the provided URL (the durable, conversation-scoped
 *      videos-bucket URL — gets deleted when the conversation is deleted)
 *   2. Upload into the videos bucket under the user's PERMANENT prefix
 *   3. Insert an `assets` row (file_type='video')
 *   4. Mark generated_videos[entry_id].saved_to_asset_id on the source message
 *
 * Body: { message_id, entry_id, url, source_asset_id?, file_name? }
 * Returns: { success: true, asset: { id, url, ... } }
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { sanitizeFilename, getUniqueFilename } from "@/lib/utils/filename";
import { markVideoEntrySaved } from "@/lib/ai/shared/generatedVideosEnvelope";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FETCH_BYTES = 100 * 1024 * 1024; // 100MB — matches the videos bucket ceiling
const ALLOWED_MIMES = new Set(["video/mp4", "video/quicktime", "video/webm"]);

function _extForMime(mime) {
  if (mime === "video/quicktime") return "mov";
  if (mime === "video/webm") return "webm";
  return "mp4";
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

    const { message_id, entry_id, url, source_asset_id = null, file_name = null } = body || {};

    if (!message_id || !UUID_PATTERN.test(message_id)) {
      return NextResponse.json({ error: "Invalid message_id" }, { status: 400 });
    }
    if (!entry_id || typeof entry_id !== "string") {
      return NextResponse.json({ error: "Invalid entry_id" }, { status: 400 });
    }
    if (!url || typeof url !== "string" || !/^https?:\/\//.test(url)) {
      return NextResponse.json({ error: "Invalid url" }, { status: 400 });
    }

    // ── Load the source message + verify ownership via the conversation
    const { data: message, error: msgErr } = await supabase
      .from("chat_messages")
      .select("id, conversation_id, metadata")
      .eq("id", message_id)
      .maybeSingle();
    if (msgErr) {
      console.error("[save-generated-video] message lookup:", msgErr.message);
      return NextResponse.json({ error: msgErr.message }, { status: 500 });
    }
    if (!message) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const { data: convo, error: convoErr } = await supabase
      .from("conversations")
      .select("id, user_id")
      .eq("id", message.conversation_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (convoErr || !convo) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const generatedVideos = message.metadata?.generated_videos || [];
    const entry = generatedVideos.find((e) => e?.id === entry_id);
    if (!entry) {
      return NextResponse.json({ error: "Envelope entry not found on message" }, { status: 404 });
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

    // ── Fetch the clip
    const fetchRes = await fetch(url);
    if (!fetchRes.ok) {
      return NextResponse.json({ error: `Source fetch failed: ${fetchRes.status}` }, { status: 502 });
    }
    const mimeType = fetchRes.headers.get("content-type")?.split(";")[0] || "video/mp4";
    if (!ALLOWED_MIMES.has(mimeType)) {
      return NextResponse.json({ error: `Unsupported mime type: ${mimeType}` }, { status: 415 });
    }
    if (Number(fetchRes.headers.get("content-length") || "0") > MAX_FETCH_BYTES) {
      return NextResponse.json({ error: "Clip exceeds 100MB" }, { status: 413 });
    }
    const buffer = Buffer.from(await fetchRes.arrayBuffer());
    if (buffer.byteLength > MAX_FETCH_BYTES) {
      return NextResponse.json({ error: "Clip exceeds 100MB (post-fetch)" }, { status: 413 });
    }

    // ── Upload to the PERMANENT library prefix in the videos bucket
    const ext = _extForMime(mimeType);
    const desired = sanitizeFilename(file_name || `reel_${Date.now()}.${ext}`);
    const { filename: uniqueName } = await getUniqueFilename(supabase, user.id, desired);
    const storagePath = `${user.id}/${Date.now()}_${uniqueName}`;

    const { error: uploadErr } = await supabase.storage
      .from("videos")
      .upload(storagePath, buffer, { contentType: mimeType, upsert: false });
    if (uploadErr) {
      console.error("[save-generated-video] storage upload:", uploadErr.message);
      return NextResponse.json({ error: "Storage upload failed" }, { status: 500 });
    }

    const { data: signedUrlData, error: signErr } = await supabase.storage
      .from("videos")
      .createSignedUrl(storagePath, 31536000);
    if (signErr) {
      await supabase.storage.from("videos").remove([storagePath]);
      console.error("[save-generated-video] sign url:", signErr.message);
      return NextResponse.json({ error: "Failed to sign URL" }, { status: 500 });
    }

    // ── Insert the assets row
    const { data: asset, error: insertErr } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        file_name: uniqueName,
        file_type: "video",
        file_size: buffer.byteLength,
        storage_path: storagePath,
        mime_type: mimeType,
        source_url: signedUrlData.signedUrl,
        description: "AI-generated reel",
      })
      .select()
      .single();
    if (insertErr) {
      await supabase.storage.from("videos").remove([storagePath]);
      console.error("[save-generated-video] db insert:", insertErr.message);
      return NextResponse.json({ error: "Failed to save asset row" }, { status: 500 });
    }

    // ── Mark the envelope entry saved
    const updatedGeneratedVideos = markVideoEntrySaved(generatedVideos, entry_id, asset.id);
    const nextMetadata = { ...(message.metadata || {}), generated_videos: updatedGeneratedVideos };
    const { error: updateMsgErr } = await supabase
      .from("chat_messages")
      .update({ metadata: nextMetadata })
      .eq("id", message_id);
    if (updateMsgErr) {
      console.warn("[save-generated-video] envelope update failed:", updateMsgErr.message);
      return NextResponse.json({
        success: true,
        asset: { ...asset, url: signedUrlData.signedUrl },
        envelopeUpdateFailed: true,
      });
    }

    return NextResponse.json({ success: true, asset: { ...asset, url: signedUrlData.signedUrl } });
  } catch (err) {
    console.error("[save-generated-video] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to save generated video" }, { status: 500 });
  }
}
