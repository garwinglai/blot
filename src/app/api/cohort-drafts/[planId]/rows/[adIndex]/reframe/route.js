/**
 * POST /api/cohort-drafts/:planId/rows/:adIndex/reframe
 *   Body: { ratio: "4:5" | "9:16" }
 *
 * Make one placement-sized version of an ad on demand. Takes the ad's approved
 * 1:1 image and reshapes THAT image into the requested ratio by outpainting the
 * background (same subject/composition, not a new scene), saves it as an asset,
 * and merges it into the box's `asset_variants` map. Push then serves this crop
 * to the matching placement instead of letting Meta auto-crop the square.
 *
 * Costs one image credit (metered via meterFor). Fired by the "Make [size]"
 * action in the placement editor — an explicit, per-placement upgrade, so it is
 * NOT gated by CREATIVE_MULTI_RATIO_ENABLED (the user opted in by clicking).
 *
 * Returns { draft, asset } so the editor absorbs the new draft + the new asset
 * (for the assets cache) without a refetch.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { editImage } from "@/services/fal";
import { meterFor } from "@/lib/billing/credits";
import { saveImageUrlToAssets } from "@/services/assets/saveImageUrlToAssets";
import { reframeInstruction, VARIANT_ASPECTS } from "@/lib/ads/creative/reframe";
import { normalizeAssetVariants } from "@/lib/ads/cohortDraft/cohortDraftShape";

export const maxDuration = 300;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REFRAME_TIMEOUT_MS = 120_000;
const REFRAME_MAX_RETRIES = 1;
// Short-lived signed URL for the base image — it only needs to live long enough
// for the image model to fetch it.
const PRIMARY_URL_TTL_SECONDS = 3600;

const DRAFT_COLS = "id, plan_id, user_id, creatives, locked_state, created_at, updated_at";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Reframing re-renders the image through Fal. Ungated until now.
    const gate = await spendGate(user, supabase);
    if (gate) return gate;

    const { planId, adIndex: adIndexParam } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }
    const adIndex = Number(adIndexParam);
    if (!Number.isInteger(adIndex) || adIndex < 0) {
      return NextResponse.json({ error: "Invalid ad index" }, { status: 400 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const ratio = body?.ratio;
    if (!VARIANT_ASPECTS.includes(ratio)) {
      console.warn("[reframe] bad ratio", { planId, adIndex, ratio });
      return NextResponse.json(
        { error: `ratio must be one of: ${VARIANT_ASPECTS.join(", ")}` },
        { status: 400 },
      );
    }
    console.log("[reframe] start", { planId, adIndex, ratio, userId: user.id });

    // ── Load the draft + locate the ad.
    const { data: draft, error: loadErr } = await supabase
      .from("creative_cohort_drafts")
      .select(DRAFT_COLS)
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (loadErr) {
      console.error("[reframe load]", loadErr.message);
      return NextResponse.json({ error: loadErr.message }, { status: 500 });
    }
    if (!draft) {
      console.warn("[reframe] draft not found", { planId, adIndex });
      return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    }
    const idx = (draft.creatives || []).findIndex((c) => c?.ad_index === adIndex);
    if (idx === -1) {
      console.warn("[reframe] ad_index not in draft", {
        planId, adIndex, available: (draft.creatives || []).map((c) => c?.ad_index),
      });
      return NextResponse.json(
        { error: `No creative with ad_index=${adIndex} in this draft` },
        { status: 404 },
      );
    }
    const creative = draft.creatives[idx];
    const primaryAssetId = creative?.asset_id || null;
    if (!primaryAssetId) {
      console.warn("[reframe] no primary asset_id on creative", { planId, adIndex });
      return NextResponse.json({ error: "This ad has no base image to reshape yet." }, { status: 400 });
    }
    console.log("[reframe] ad located", {
      adIndex,
      primaryAssetId,
      existingVariants: creative?.asset_variants ? Object.keys(creative.asset_variants) : [],
    });

    // ── Resolve the primary image URL (the 1:1 we reshape from). The stored
    // source_url can be stale/absent for generated assets, so we re-sign a fresh
    // URL from storage_path — the same way /api/assets serves the preview image.
    const { data: primaryAsset, error: assetErr } = await supabase
      .from("assets")
      .select("id, storage_path")
      .eq("id", primaryAssetId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (assetErr || !primaryAsset?.storage_path) {
      console.error("[reframe] primary asset lookup failed", {
        planId, adIndex, primaryAssetId, error: assetErr?.message, foundRow: !!primaryAsset,
        hasStoragePath: !!primaryAsset?.storage_path,
      });
      return NextResponse.json({ error: "Couldn't load the base image." }, { status: 404 });
    }
    const { data: signed, error: signErr } = await supabase.storage
      .from("assets")
      .createSignedUrl(primaryAsset.storage_path, PRIMARY_URL_TTL_SECONDS);
    if (signErr || !signed?.signedUrl) {
      console.error("[reframe] sign base image failed", {
        planId, adIndex, storagePath: primaryAsset.storage_path, error: signErr?.message,
      });
      return NextResponse.json({ error: "Couldn't load the base image." }, { status: 500 });
    }
    console.log("[reframe] base image ready", { adIndex, storagePath: primaryAsset.storage_path });

    // ── Reshape into the requested ratio, then persist as a new asset.
    console.log("[reframe] editImage start", { adIndex, ratio });
    const res = await editImage({
      imageUrls: [signed.signedUrl],
      instruction: reframeInstruction(ratio),
      aspectRatio: ratio,
      timeoutMs: REFRAME_TIMEOUT_MS,
      maxRetries: REFRAME_MAX_RETRIES,
      meter: meterFor({ userId: user.id, supabase }, "image"),
    });
    console.log("[reframe] editImage result", {
      adIndex, ratio, ok: res?.ok, hasUrl: !!res?.url,
      width: res?.width, height: res?.height, error: res?.error,
    });
    if (!res?.ok || !res?.url) {
      console.error("[reframe] editImage failed", { planId, adIndex, ratio, error: res?.error });
      return NextResponse.json(
        { error: res?.error || "Couldn't make that size. Try again." },
        { status: 502 },
      );
    }
    // NOTE: width/height omitted on purpose — the assets table has no
    // original_width/original_height columns, so passing them makes the insert
    // fail. The reframed dimensions still live in the asset_variants map below.
    const newAsset = await saveImageUrlToAssets({
      supabase,
      userId: user.id,
      url: res.url,
      derivationType: "generated",
    });
    console.log("[reframe] new asset saved", { adIndex, ratio, newAssetId: newAsset?.id });

    // ── Merge into asset_variants. Keep any still-valid existing variants (their
    // 1:1 must still match the primary asset); otherwise start fresh. Always pin
    // the 1:1 to the current primary so the set stays valid downstream.
    const existing = creative.asset_variants;
    const existingValid = existing?.["1:1"]?.asset_id === primaryAssetId;
    const merged = normalizeAssetVariants({
      ...(existingValid ? existing : {}),
      "1:1": {
        asset_id: primaryAssetId,
        width: null,
        height: null,
      },
      [ratio]: {
        asset_id: newAsset.id,
        width: res.width || null,
        height: res.height || null,
      },
    });

    const updatedCreatives = [...draft.creatives];
    updatedCreatives[idx] = { ...creative, asset_variants: merged };

    const { data: saved, error: saveErr } = await supabase
      .from("creative_cohort_drafts")
      .update({ creatives: updatedCreatives })
      .eq("id", draft.id)
      .select(DRAFT_COLS)
      .single();
    if (saveErr) {
      // The asset + its credit are already spent; only the bind failed. Surface
      // the error but leave the asset in the library so nothing is lost.
      console.error("[reframe] draft save failed", { planId, adIndex, error: saveErr.message });
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }
    console.log("[reframe] done", {
      planId, adIndex, ratio, newAssetId: newAsset?.id,
      variants: merged ? Object.keys(merged) : [],
    });

    return NextResponse.json({ draft: saved, asset: newAsset });
  } catch (err) {
    console.error("[reframe] uncaught error", { message: err?.message, stack: err?.stack });
    return NextResponse.json({ error: err?.message || "Failed to make that size" }, { status: 500 });
  }
}
