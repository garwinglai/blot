/**
 * Commit a full creative into one cohort box — the "Use this creative" bind.
 *
 * POST /api/cohort-drafts/:planId/bind
 *   Body: {
 *     ad_index?: number,            // explicit target box; omit to auto-pick
 *     angle:     { label, framework?, awareness_level? },
 *     asset_id:  string (uuid),     // the approved creative image (required)
 *     copy?:     { primary_texts[], headlines[], descriptions[] },  // strings or {text,length}
 *     cta?:      string,
 *     landing_url?: string,
 *   }
 *
 * This is the connective tissue of the image-first creative phase: when the
 * user clicks "Use this creative" in chat, the approved image + the copy it
 * was generated with land in one ad slot at once (Option A — fill = commit).
 * Status is re-derived server-side; a whole payload lands the box as
 * `complete`. Returns { draft, ad_index, status } so the caller can re-render
 * and Blot can read the new slot counter next turn.
 *
 * Target resolution (resolveBindTarget): explicit ad_index wins; else the
 * first open box matching the angle label; else the first open box.
 *
 * Mirrors the per-row PATCH route's auth + load + save shape — the only
 * difference is it writes every field of one box together instead of one row.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  applyBind,
  resolveBindTarget,
  deriveCounts,
} from "@/lib/ads/cohortDraft/cohortDraftShape";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const { ad_index, angle, asset_id, copy, cta, landing_url, asset_variants } = body || {};

    // asset_id is the one hard requirement — the image IS the creative being
    // committed. Everything else can be partial; status derivation reports
    // whether the box ended up complete.
    if (typeof asset_id !== "string" || !UUID_PATTERN.test(asset_id)) {
      return NextResponse.json(
        { error: "asset_id must be a valid uuid" },
        { status: 400 },
      );
    }
    if (ad_index != null && (!Number.isInteger(ad_index) || ad_index < 0)) {
      return NextResponse.json(
        { error: "ad_index must be a non-negative integer when provided" },
        { status: 400 },
      );
    }

    // Load the current draft.
    const { data: draft, error: loadErr } = await supabase
      .from("creative_cohort_drafts")
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (loadErr) {
      console.error("[cohort-drafts bind load]", loadErr.message);
      return NextResponse.json({ error: loadErr.message }, { status: 500 });
    }
    if (!draft) {
      return NextResponse.json(
        { error: "Draft not found. Create it first with PUT." },
        { status: 404 },
      );
    }

    const idx = resolveBindTarget(draft.creatives || [], { ad_index, angle });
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

    const boundCreative = applyBind(draft.creatives[idx], {
      angle,
      asset_id,
      asset_variants,
      copy,
      cta,
      landing_url,
    });
    const updatedCreatives = [...draft.creatives];
    updatedCreatives[idx] = boundCreative;

    const { data: saved, error: saveErr } = await supabase
      .from("creative_cohort_drafts")
      .update({ creatives: updatedCreatives })
      .eq("id", draft.id)
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .single();

    if (saveErr) {
      console.error("[cohort-drafts bind save]", saveErr.message);
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    console.log("[cohort-drafts bind] bound creative", {
      plan_id: planId,
      ad_index: boundCreative.ad_index,
      status: boundCreative.status,
      counts: deriveCounts(saved.creatives),
    });

    return NextResponse.json({
      draft: saved,
      ad_index: boundCreative.ad_index,
      status: boundCreative.status,
      counts: deriveCounts(saved.creatives),
    });
  } catch (err) {
    console.error("[cohort-drafts bind] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to bind creative" },
      { status: 500 },
    );
  }
}
