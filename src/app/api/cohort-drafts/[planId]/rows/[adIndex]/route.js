/**
 * Granular per-row updates for the cohort draft.
 *
 * PATCH /api/cohort-drafts/:planId/rows/:adIndex
 *   Body: { row_key: 'angle'|'asset'|'landing_url'|'cta'|'copy', value: any,
 *           lock?: boolean, if_matches?: any }
 *
 *   - Updates a single row on a single ad in the draft.
 *   - When `lock` is provided, also flips the lock on that row.
 *   - When `if_matches` is provided, the write is refused with 409 if the row
 *     has moved since the caller read it (see lib/ads/cohortDraft/rowBaseline).
 *     This is the ONLY guard against one writer clobbering another, and it lives
 *     here because this endpoint is where every writer meets.
 *   - Re-derives status server-side after the update.
 *   - Returns the updated draft so the caller can re-render.
 *
 * Why a separate endpoint vs PUT on the parent: chat-driven updates
 * touch one row at a time and we want minimal payloads + clean
 * optimistic UI patches. PUT is used for bulk save / reset; PATCH is
 * the working keyboard.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { findCompetitorReferenceIds } from "@/lib/research/referenceAsset";
import {
  applyRowUpdate,
  setLock,
  WRITABLE_ROW_KEYS,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import { findRowConflicts } from "@/lib/ads/cohortDraft/rowBaseline";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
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
    const { row_key, value, lock, if_matches } = body || {};
    if (!WRITABLE_ROW_KEYS.includes(row_key)) {
      return NextResponse.json(
        { error: `row_key must be one of: ${WRITABLE_ROW_KEYS.join(", ")}` },
        { status: 400 },
      );
    }

    // ⚠️ A saved competitor ad may be a reference for a NEW picture, never the
    // owner's own ad creative — pushing someone else's creative under your page
    // is a trademark and Meta-policy problem. The pickers filter these out, but
    // this is the one chokepoint every bind goes through.
    // See lib/assets/competitorReference.js.
    if (row_key === "asset" || row_key === "cards") {
      const candidateIds = row_key === "asset"
        ? [value]
        : (Array.isArray(value) ? value : []).map((c) => (typeof c === "string" ? c : c?.asset_id));
      const blocked = await findCompetitorReferenceIds(supabase, user.id, candidateIds.filter((v) => typeof v === "string"));
      if (blocked.length > 0) {
        return NextResponse.json(
          {
            error: "That image is a competitor ad saved from research. You can point at it in chat to make your own version, but it can't be used as your ad's creative.",
          },
          { status: 400 },
        );
      }
    }

    // Load the current draft.
    const { data: draft, error: loadErr } = await supabase
      .from("creative_cohort_drafts")
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (loadErr) {
      console.error("[cohort-drafts PATCH load]", loadErr.message);
      return NextResponse.json({ error: loadErr.message }, { status: 500 });
    }
    if (!draft) {
      return NextResponse.json(
        { error: "Draft not found. Create it first with PUT." },
        { status: 404 },
      );
    }

    const idx = (draft.creatives || []).findIndex((c) => c?.ad_index === adIndex);
    if (idx === -1) {
      return NextResponse.json(
        { error: `No creative with ad_index=${adIndex} in this draft` },
        { status: 404 },
      );
    }

    // Concurrency guard. The caller told us what it believed the row held; if
    // the ad has moved on, refuse and hand back what moved so the caller can ask
    // the user instead of silently overwriting their work.
    if (if_matches !== undefined) {
      const conflicts = findRowConflicts(draft.creatives[idx], row_key, if_matches);
      if (conflicts.length > 0) {
        console.log("[cohort-drafts PATCH conflict]", { planId, adIndex, row_key, fields: conflicts.map((c) => c.field) });
        return NextResponse.json(
          { error: "row_changed", conflicts, draft },
          { status: 409 },
        );
      }
    }

    const updatedCreative = applyRowUpdate(draft.creatives[idx], row_key, value);
    const updatedCreatives = [...draft.creatives];
    updatedCreatives[idx] = updatedCreative;

    const updatedLockedState =
      typeof lock === "boolean"
        ? setLock(draft.locked_state || {}, adIndex, row_key, lock)
        : draft.locked_state || {};

    const { data: saved, error: saveErr } = await supabase
      .from("creative_cohort_drafts")
      .update({
        creatives: updatedCreatives,
        locked_state: updatedLockedState,
      })
      .eq("id", draft.id)
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .single();

    if (saveErr) {
      console.error("[cohort-drafts PATCH save]", saveErr.message);
      return NextResponse.json({ error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({ draft: saved });
  } catch (err) {
    console.error("[cohort-drafts PATCH] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to patch row" }, { status: 500 });
  }
}
