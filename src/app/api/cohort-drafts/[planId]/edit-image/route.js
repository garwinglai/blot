/**
 * POST /api/cohort-drafts/[planId]/edit-image
 *
 * Commit a canvas-edited image back onto ONE ad in the creative draft.
 *
 * The user opens an ad's image in the Canvas (Edit button on the asset), reworks
 * it (text, crop, background), and clicks "Update creative". The flattened result
 * arrives here as a data URL. We:
 *   1. upload the edited bytes into the user's assets bucket,
 *   2. INSERT a brand-new `assets` row (fresh UUID) — the OLD asset is never
 *      touched or overwritten, so the original stays in the library,
 *   3. point the ad's `asset` row at the new asset id (applyRowUpdate) and persist.
 *
 * With `card_index` the same flow rebinds ONE carousel card instead of the ad's
 * single asset — the rest of the cards[] array is untouched.
 *
 * With `bind: false` steps 1-2 run and step 3 does NOT: the edited image lands
 * in the library and the ad is left exactly as it was. That's the path for
 * editing an image that is still only a PROPOSAL (the ad-redraft approval card),
 * where writing to the ad is the approve button's job and nothing else's.
 *
 * Mirrors the row PATCH endpoint's auth + draft load; the only extra work is
 * turning the data URL into a durable asset first. Returns the updated draft (so
 * the editor re-renders) plus the new asset (so the assets cache can absorb it).
 *
 * Body:   { ad_index: number, image_data_url: string, card_index?: number,
 *            edit_prompt?: string, source_asset_id?: string, bind?: boolean }
 * Returns: { draft, asset } — `draft` is null when bind is false.
 */

import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import { loadDraftRow } from "@/lib/ads/cohortDraft/draftStore";
import { saveCreatives, CreativeLaunchedError } from "@/lib/ads/cohortDraft/draftSave";
import { applyRowUpdate } from "@/lib/ads/cohortDraft/cohortDraftShape";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 15 * 1024 * 1024; // matches the assets upload ceiling
const SIGNED_URL_TTL_SECONDS = 31_536_000; // 1 year
const MIME_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

// Decode a `data:image/<png|jpeg|webp>;base64,...` URL into { mime, buffer }, or
// null if it's malformed, the wrong type, or over the size ceiling.
function decodeDataUrl(dataUrl) {
  const m =
    typeof dataUrl === "string" &&
    dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  if (!m) return null;
  const buffer = Buffer.from(m[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_BYTES) return null;
  return { mime: m[1], buffer };
}

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { planId } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const adIndex = Number(body?.ad_index);
    if (!Number.isInteger(adIndex) || adIndex < 0) {
      return NextResponse.json({ error: "Invalid ad_index" }, { status: 400 });
    }
    // Carousel edit: which card the new image belongs to. Absent (or null) means
    // the ad's single `asset` row, which is the original behaviour.
    const hasCardIndex = body?.card_index != null;
    const cardIndex = hasCardIndex ? Number(body.card_index) : null;
    if (hasCardIndex && (!Number.isInteger(cardIndex) || cardIndex < 0)) {
      return NextResponse.json({ error: "Invalid card_index" }, { status: 400 });
    }
    // What the user asked the canvas to do (an AI edit instruction), plus the
    // asset this was edited FROM. Both optional — a crop or a text overlay has
    // no prompt, and the details panel simply shows no prompt section then.
    const editPrompt = typeof body?.edit_prompt === "string" && body.edit_prompt.trim()
      ? body.edit_prompt.trim().slice(0, 4000)
      : null;
    const sourceAssetId = typeof body?.source_asset_id === "string" ? body.source_asset_id : null;
    // Default true — every existing caller edits an image that IS the ad's.
    const bind = body?.bind !== false;
    const decoded = decodeDataUrl(body?.image_data_url);
    if (!decoded) {
      return NextResponse.json(
        { error: "Invalid or oversized image_data_url" },
        { status: 400 },
      );
    }

    // ── Load the draft (and confirm the ad exists) BEFORE spending a storage
    // write, so a bad ad_index fails cheaply.
    const draft = await loadDraftRow(supabase, user.id, planId);
    if (!draft) {
      return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    }
    const idx = (draft.creatives || []).findIndex((c) => c?.ad_index === adIndex);
    if (idx === -1) {
      return NextResponse.json(
        { error: `No creative with ad_index=${adIndex} in this draft` },
        { status: 404 },
      );
    }
    // Same reason: fail a bad card index BEFORE the upload, so it never leaves an
    // orphan asset in the library.
    const existingCards = Array.isArray(draft.creatives[idx]?.cards) ? draft.creatives[idx].cards : [];
    if (cardIndex != null && cardIndex >= existingCards.length) {
      return NextResponse.json(
        { error: `No card at index ${cardIndex} on this ad` },
        { status: 404 },
      );
    }

    // ── Upload the edited bytes into the assets bucket under the user's prefix. A
    // timestamp + random id keeps the path unique and never collides with the
    // original image's object.
    const ext = MIME_EXT[decoded.mime] || "png";
    const storagePath = `${user.id}/${Date.now()}_${randomUUID()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from("assets")
      .upload(storagePath, decoded.buffer, { contentType: decoded.mime, upsert: false });
    if (uploadErr) {
      console.error("[edit-image upload]", uploadErr.message);
      return NextResponse.json({ error: "Storage upload failed" }, { status: 500 });
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
    if (signErr || !signed?.signedUrl) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[edit-image sign]", signErr?.message);
      return NextResponse.json({ error: "Failed to sign URL" }, { status: 500 });
    }

    // ── INSERT a new asset row (fresh UUID). The original asset is left intact.
    const { data: asset, error: insertErr } = await supabase
      .from("assets")
      .insert({
        user_id: user.id,
        file_name: `canvas-edit_${Date.now()}.${ext}`,
        file_type: "image",
        file_size: decoded.buffer.byteLength,
        storage_path: storagePath,
        mime_type: decoded.mime,
        source_url: signed.signedUrl,
        description: "Edited in canvas",
        ...(editPrompt ? { generation_prompt: editPrompt } : {}),
        ...(sourceAssetId ? { generation_source_asset_id: sourceAssetId } : {}),
      })
      .select()
      .single();
    if (insertErr) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.error("[edit-image insert]", insertErr.message);
      return NextResponse.json({ error: "Failed to save asset" }, { status: 500 });
    }

    // ── Proposal edit: the image is a suggestion the user hasn't accepted yet.
    // It belongs in the library (they made it, it cost them something) but NOT
    // on the ad — approving the proposal is what puts it there.
    if (!bind) {
      return NextResponse.json({ draft: null, asset: { ...asset, url: signed.signedUrl } });
    }

    // ── Point the ad at the new asset. applyRowUpdate("asset", id) swaps asset_id
    // and re-derives status; a stale asset_variants set is ignored downstream (the
    // 1:1 no longer matches the new asset_id), exactly like a manual asset swap.
    //
    // Carousel: swap only cards[card_index].asset_id and write the whole array
    // back through the "cards" row, so headlines/order on every other card ride
    // through untouched.
    const updatedCreatives = [...draft.creatives];
    if (cardIndex != null) {
      const nextCards = existingCards.map((c, i) => (i === cardIndex ? { ...c, asset_id: asset.id } : c));
      updatedCreatives[idx] = applyRowUpdate(draft.creatives[idx], "cards", nextCards);
    } else {
      updatedCreatives[idx] = applyRowUpdate(draft.creatives[idx], "asset", asset.id);
    }

    // Only this ad is written (base = what was loaded), so another ad changed while the
    // picture was being made is left alone.
    let saved = null;
    let saveErr = null;
    try {
      saved = await saveCreatives(supabase, user.id, planId, updatedCreatives, { base: draft.creatives });
    } catch (err) {
      saveErr = err;
    }
    if (saveErr) {
      if (saveErr instanceof CreativeLaunchedError) {
        return NextResponse.json({ error: saveErr.message, code: saveErr.code }, { status: 409 });
      }
      // The asset is already saved to the library; only the bind failed. Surface
      // the error but leave the new asset in place (the user can re-pick it).
      console.error("[edit-image bind]", saveErr.message);
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({
      draft: saved,
      asset: { ...asset, url: signed.signedUrl },
    });
  } catch (err) {
    console.error("[edit-image] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to update image" },
      { status: 500 },
    );
  }
}
