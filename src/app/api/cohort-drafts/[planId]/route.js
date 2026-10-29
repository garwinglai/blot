/**
 * Cohort draft API — backs the creative editor.
 *
 * GET /api/cohort-drafts/:planId
 *   Returns { draft } or { draft: null } if none exists yet.
 *
 * PUT /api/cohort-drafts/:planId
 *   Body: { creatives, locked_state? }
 *   Replaces the plan's ads (draftStore: one row per ad). Re-derives status on
 *   every creative server-side so a misbehaving client can't store
 *   contradictory statuses. 409 when it would change an ad that is live on Meta.
 *
 * DELETE /api/cohort-drafts/:planId
 *   Removes the draft: its ads and its build session. 409 when an ad is live.
 *
 * All routes are RLS-scoped to the authenticated user. The plan_id is
 * additionally verified to belong to the user (defense in depth — RLS
 * on creative_cohort_drafts would catch this too).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { validateCreative } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { loadDraftRow } from "@/lib/ads/cohortDraft/draftStore";
import { saveCreatives, deleteDraft, CreativeLaunchedError } from "@/lib/ads/cohortDraft/draftSave";

const launchedResponse = (err) =>
  NextResponse.json({ error: err.message, code: err.code, ad_indexes: err.adIndexes }, { status: 409 });

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function _verifyPlanOwnership(supabase, userId, planId) {
  const { data, error } = await supabase
    .from("campaign_plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    return { ok: false, status: 500, message: error.message };
  }
  if (!data) {
    return { ok: false, status: 404, message: "Plan not found" };
  }
  return { ok: true };
}

// ── GET ───────────────────────────────────────────────────────────────────

export async function GET(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { planId } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const draft = await loadDraftRow(supabase, user.id, planId);

    return NextResponse.json({ draft: draft || null });
  } catch (err) {
    console.error("[cohort-drafts GET] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to fetch draft" }, { status: 500 });
  }
}

// ── PUT (upsert) ─────────────────────────────────────────────────────────

export async function PUT(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { planId } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const ownership = await _verifyPlanOwnership(supabase, user.id, planId);
    if (!ownership.ok) {
      return NextResponse.json({ error: ownership.message }, { status: ownership.status });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const { creatives, locked_state } = body || {};
    if (!Array.isArray(creatives)) {
      return NextResponse.json({ error: "creatives must be an array" }, { status: 400 });
    }
    for (const c of creatives) {
      const v = validateCreative(c);
      if (!v.valid) {
        return NextResponse.json(
          { error: `Invalid creative at ad_index=${c?.ad_index ?? "?"}: ${v.reason}` },
          { status: 400 },
        );
      }
    }
    let data;
    try {
      data = await saveCreatives(supabase, user.id, planId, creatives, {
        lockedState: locked_state && typeof locked_state === "object" ? locked_state : {},
      });
    } catch (err) {
      if (err instanceof CreativeLaunchedError) return launchedResponse(err);
      console.error("[cohort-drafts PUT]", err.message);
      return NextResponse.json({ error: err.message }, { status: 500 });
    }

    return NextResponse.json({ draft: data });
  } catch (err) {
    console.error("[cohort-drafts PUT] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to save draft" }, { status: 500 });
  }
}

// ── DELETE ───────────────────────────────────────────────────────────────

export async function DELETE(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { planId } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    try {
      await deleteDraft(supabase, user.id, planId);
    } catch (err) {
      if (err instanceof CreativeLaunchedError) return launchedResponse(err);
      console.error("[cohort-drafts DELETE]", err.message);
      return NextResponse.json({ error: err.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("[cohort-drafts DELETE] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to delete draft" }, { status: 500 });
  }
}
