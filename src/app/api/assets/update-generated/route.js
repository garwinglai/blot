/**
 * POST /api/assets/update-generated
 *
 * Replace the IMAGE of a chat_messages.metadata.generated_images envelope entry
 * with an edited version from the Canvas (a data URL). Powers the "Update
 * creative" button: the user opens a chat creative in the canvas, reworks it
 * (resize, text, crop), and commits the result back onto the SAME card — same
 * entry id, same creative_context, new image.
 *
 * Unlike save-generated (which promotes a copy into the permanent assets
 * library), this writes the edited bytes into the CONVERSATION-SCOPED
 * chat-generated bucket — the same place the original generated image lives —
 * and only swaps entry.url. No assets row is created, so intermediate canvas
 * edits don't clutter the library; the bytes are swept when the conversation is
 * deleted (same lifecycle as the original generated image).
 *
 * Body:   { message_id: uuid, entry_id: string, image_data_url: string,
 *            edit_prompt?: string }
 * Returns: { success: true, url }
 */

import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  updateEntryUrl,
  validateGeneratedImages,
} from "@/lib/ai/shared/generatedImagesEnvelope";
import { chatGeneratedPrefix } from "@/services/assets/persistGeneratedImage";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 15 * 1024 * 1024; // matches upload + persist ceilings
const MIME_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

// Decode a `data:image/<png|jpeg|webp>;base64,...` URL into { mime, buffer },
// or null if it's malformed, the wrong type, or over the size ceiling.
function decodeDataUrl(dataUrl) {
  const m =
    typeof dataUrl === "string" &&
    dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (!m) return null;
  const buffer = Buffer.from(m[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_BYTES) return null;
  return { mime: m[1], buffer };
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

    const { message_id, entry_id, image_data_url, edit_prompt = null } = body || {};
    if (!message_id || !UUID_PATTERN.test(message_id)) {
      return NextResponse.json({ error: "Invalid message_id" }, { status: 400 });
    }
    if (!entry_id || typeof entry_id !== "string") {
      return NextResponse.json({ error: "Invalid entry_id" }, { status: 400 });
    }
    const decoded = decodeDataUrl(image_data_url);
    if (!decoded) {
      return NextResponse.json(
        { error: "Invalid or oversized image_data_url" },
        { status: 400 },
      );
    }

    // Load the message + verify the user owns its conversation.
    const { data: message, error: msgErr } = await supabase
      .from("chat_messages")
      .select("id, conversation_id, metadata")
      .eq("id", message_id)
      .maybeSingle();
    if (msgErr) {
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

    const generatedImages = message.metadata?.generated_images || [];
    const entry = generatedImages.find((e) => e?.id === entry_id);
    if (!entry) {
      return NextResponse.json(
        { error: "Envelope entry not found on message" },
        { status: 404 },
      );
    }

    // Write the edited bytes to the conversation-scoped chat-generated bucket. A
    // fresh file id busts caches and leaves the original image untouched.
    const ext = MIME_EXT[decoded.mime] || "png";
    const storagePath = `${chatGeneratedPrefix(user.id, message.conversation_id)}/${randomUUID()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from("assets")
      .upload(storagePath, decoded.buffer, { contentType: decoded.mime, upsert: false });
    if (uploadErr) {
      console.error("[update-generated] storage upload:", uploadErr.message);
      return NextResponse.json({ error: "Storage upload failed" }, { status: 500 });
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31_536_000);
    if (signErr || !signed?.signedUrl) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[update-generated] sign url:", signErr?.message);
      return NextResponse.json({ error: "Failed to sign URL" }, { status: 500 });
    }

    const updated = updateEntryUrl(
      generatedImages,
      entry_id,
      signed.signedUrl,
      typeof edit_prompt === "string" && edit_prompt.trim() ? edit_prompt.trim().slice(0, 4000) : null,
    );
    const v = validateGeneratedImages(updated);
    if (!v.valid) {
      console.warn("[update-generated] invalid envelope after update", v.errors);
    }
    const nextMetadata = {
      ...(message.metadata || {}),
      generated_images: updated,
    };
    const { error: updErr } = await supabase
      .from("chat_messages")
      .update({ metadata: nextMetadata })
      .eq("id", message_id);
    if (updErr) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[update-generated] envelope update:", updErr.message);
      return NextResponse.json({ error: "Failed to update message" }, { status: 500 });
    }

    return NextResponse.json({ success: true, url: signed.signedUrl });
  } catch (err) {
    console.error("[update-generated] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to update creative" },
      { status: 500 },
    );
  }
}
