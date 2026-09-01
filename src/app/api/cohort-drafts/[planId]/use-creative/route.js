/**
 * "Use this creative" — commit a generated creative into a cohort box.
 *
 * POST /api/cohort-drafts/:planId/use-creative
 *   Body: { message_id, entry_id, ad_index? }
 *
 * Flow (one click → a filled ad):
 *   1. Load the chat_messages envelope, find the generated-image entry.
 *   2. Save the chat preview as the PRIMARY 1:1 asset (it already cost a credit;
 *      we reuse it rather than regenerate a square).
 *   3. Bind angle + copy + cta into the box.
 *
 * With CREATIVE_MULTI_RATIO_ENABLED=true it also RESHAPES that same approved
 * image into 4:5 + 9:16 (in parallel) and binds an asset_variants map: hand
 * nano-banana the 1:1 and ask it to recompose THAT image into the new aspect by
 * outpainting the background — same subject + composition, not a new scene.
 * Off by default; see the flag below. A reshape failure falls back to the single
 * 1:1 bind either way, matching the legacy /bind behavior.
 *
 * Mirrors /bind for auth + draft load/save.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { editImage } from "@/services/fal";
import { meterFor } from "@/lib/billing/credits";
import { saveImageUrlToAssets } from "@/services/assets/saveImageUrlToAssets";
import { reframeInstruction, VARIANT_ASPECTS } from "@/lib/ads/creative/reframe";
import {
  getCreativeContext,
  markEntrySaved,
} from "@/lib/ai/shared/generatedImagesEnvelope";
import {
  applyBind,
  resolveBindTarget,
  deriveCounts,
} from "@/lib/ads/cohortDraft/cohortDraftShape";

// Two ~60–90s generations run in parallel; give the route real headroom within
// Vercel's 300s budget.
export const maxDuration = 300;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Reuse the creative-phase image timeouts (see generateOneCreative).
const VARIANT_TIMEOUT_MS = 120_000;
const VARIANT_MAX_RETRIES = 1;

// OFF by default — opt in with CREATIVE_MULTI_RATIO_ENABLED=true.
//
// Committing an ad used to block on two more nano-banana generations, so the
// button sat on "Generating sizes…" for a minute or two and burned credits on
// every click. That cost buys nothing the user can see yet: placements aren't
// per-shape in the editor, and Meta already adapts a 1:1 across placements at
// delivery. Bind the approved square + its copy and be done. The reshape isn't
// deleted — /rows/:adIndex/reframe still makes the 4:5 / 9:16 on demand, which
// is where it belongs: when someone actually wants those crops.
const multiRatioEnabled = () => process.env.CREATIVE_MULTI_RATIO_ENABLED === "true";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Adopting a creative re-renders it at the ad's ratio (Fal). Ungated until now.
    const gate = await spendGate(user, supabase);
    if (gate) return gate;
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
    const { message_id, entry_id, ad_index } = body || {};
    if (!message_id || !UUID_PATTERN.test(message_id)) {
      return NextResponse.json({ error: "Invalid message_id" }, { status: 400 });
    }
    if (!entry_id || typeof entry_id !== "string") {
      return NextResponse.json({ error: "Invalid entry_id" }, { status: 400 });
    }
    if (ad_index != null && (!Number.isInteger(ad_index) || ad_index < 0)) {
      return NextResponse.json({ error: "ad_index must be a non-negative integer" }, { status: 400 });
    }

    // ── Load + authorize the source chat message (RLS on conversations).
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
    const { data: convo } = await supabase
      .from("conversations")
      .select("id, user_id")
      .eq("id", message.conversation_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!convo) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const generatedImages = message.metadata?.generated_images || [];
    const entry = generatedImages.find((e) => e?.id === entry_id);
    if (!entry?.url) {
      return NextResponse.json({ error: "Envelope entry not found on message" }, { status: 404 });
    }
    const cc = getCreativeContext(entry) || {};

    // ── 1. Save the preview as the primary 1:1 asset (dims from the envelope).
    let primaryAsset;
    try {
      primaryAsset = await saveImageUrlToAssets({
        supabase,
        userId: user.id,
        url: entry.url,
        derivationType: entry.derivation_type || "generated",
        width: entry.width || null,
        height: entry.height || null,
        // Carry the prompt the chat card was generated from onto the ad's asset,
        // so the plan's creative preview can explain the image too.
        generationPrompt: entry.prompt || null,
        generationSourceAssetId: entry.source_asset_id || null,
      });
    } catch (saveErr) {
      return NextResponse.json(
        { error: saveErr.message || "Failed to save the creative image" },
        { status: saveErr.status || 500 },
      );
    }

    // Mark the source envelope entry saved so the chat card flips to its saved
    // state (best-effort; the bind below is what actually matters).
    try {
      const nextImages = markEntrySaved(generatedImages, entry_id, primaryAsset.id);
      await supabase
        .from("chat_messages")
        .update({ metadata: { ...(message.metadata || {}), generated_images: nextImages } })
        .eq("id", message_id);
    } catch (e) {
      console.warn("[use-creative] envelope mark-saved failed:", e?.message);
    }

    // ── 2. Build the asset_variants set. Always include the 1:1; reframe the
    //    SAME approved image into 4:5 + 9:16 when the gate is on. We do NOT
    //    regenerate the scene from the product seeds — that produced three
    //    different images. Instead we hand nano-banana the approved 1:1 and ask
    //    it to recompose THAT image into the new aspect (outpaint the
    //    background), so all three sizes are the same creative, reshaped.
    const assetVariants = {
      "1:1": { asset_id: primaryAsset.id, width: entry.width || null, height: entry.height || null },
    };
    let variantWarning = null;

    const canRegen = multiRatioEnabled() && Boolean(primaryAsset?.url);

    if (canRegen) {
      const ctx = { userId: user.id, supabase };
      const results = await Promise.all(
        VARIANT_ASPECTS.map(async (aspect) => {
          try {
            const res = await editImage({
              imageUrls: [primaryAsset.url],
              instruction: reframeInstruction(aspect),
              aspectRatio: aspect,
              timeoutMs: VARIANT_TIMEOUT_MS,
              maxRetries: VARIANT_MAX_RETRIES,
              meter: meterFor(ctx, "image"),
            });
            if (!res?.ok) return { aspect, ok: false, error: res?.error || "generation failed" };
            const asset = await saveImageUrlToAssets({
              supabase,
              userId: user.id,
              url: res.url,
              derivationType: "generated",
              width: res.width || null,
              height: res.height || null,
              // A variant is a reframe of the approved 1:1 — record the reframe
              // instruction and point back at the image it was reframed from.
              generationPrompt: reframeInstruction(aspect),
              generationSourceAssetId: primaryAsset?.id || null,
            });
            return { aspect, ok: true, asset_id: asset.id, width: res.width || null, height: res.height || null };
          } catch (e) {
            return { aspect, ok: false, error: e?.message || "variant error" };
          }
        }),
      );
      const failed = [];
      for (const r of results) {
        if (r.ok) {
          assetVariants[r.aspect] = { asset_id: r.asset_id, width: r.width, height: r.height };
        } else {
          failed.push(r.aspect);
        }
      }
      if (failed.length) {
        variantWarning = `Couldn't generate ${failed.join(" + ")} — the other sizes were saved.`;
        console.warn("[use-creative] variant generation partial failure", { planId, failed });
      }
    }

    // ── 3. Load the draft, resolve the target box, bind the full set.
    const { data: draft, error: loadErr } = await supabase
      .from("creative_cohort_drafts")
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (loadErr) {
      return NextResponse.json({ error: loadErr.message }, { status: 500 });
    }
    if (!draft) {
      return NextResponse.json({ error: "Draft not found. Create it first with PUT." }, { status: 404 });
    }

    const idx = resolveBindTarget(draft.creatives || [], { ad_index, angle: cc.angle });
    if (idx === -1) {
      return NextResponse.json(
        {
          error:
            ad_index != null
              ? `No creative with ad_index=${ad_index} in this draft`
              : "No open box to bind — every ad is already complete.",
        },
        { status: 404 },
      );
    }

    // When only the 1:1 exists (gate off / no regen context / both variants
    // failed) bind a plain asset_id — the legacy single-asset shape.
    const onlyPrimary = Object.keys(assetVariants).length === 1;
    const boundCreative = applyBind(draft.creatives[idx], {
      angle: cc.angle || null,
      asset_id: primaryAsset.id,
      asset_variants: onlyPrimary ? null : assetVariants,
      copy: cc.copy || null,
      cta: cc.cta || null,
    });

    const updatedCreatives = [...draft.creatives];
    updatedCreatives[idx] = boundCreative;

    const { data: saved, error: saveDraftErr } = await supabase
      .from("creative_cohort_drafts")
      .update({ creatives: updatedCreatives })
      .eq("id", draft.id)
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .single();
    if (saveDraftErr) {
      return NextResponse.json({ error: saveDraftErr.message }, { status: 500 });
    }

    console.log("[use-creative] bound multi-ratio creative", {
      plan_id: planId,
      ad_index: boundCreative.ad_index,
      status: boundCreative.status,
      variants: Object.keys(assetVariants),
    });

    return NextResponse.json({
      draft: saved,
      asset: primaryAsset,
      ad_index: boundCreative.ad_index,
      status: boundCreative.status,
      counts: deriveCounts(saved.creatives),
      asset_variants: boundCreative.asset_variants || null,
      ...(variantWarning ? { warning: variantWarning } : {}),
    });
  } catch (err) {
    console.error("[use-creative] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to use this creative" },
      { status: 500 },
    );
  }
}
