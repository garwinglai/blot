/**
 * Cohort draft API — backs the creative editor (Phase 5C).
 *
 * GET /api/cohort-drafts/:planId
 *   Returns { draft } or { draft: null } if none exists yet.
 *
 * PUT /api/cohort-drafts/:planId
 *   Body: { creatives, locked_state? }
 *   Upserts the draft. UNIQUE(plan_id) means a second PUT replaces, not
 *   duplicates. Re-derives status on every creative server-side so a
 *   misbehaving client can't store contradictory statuses.
 *
 * DELETE /api/cohort-drafts/:planId
 *   Removes the draft entirely. Used when the user resets the editor.
 *
 * All routes are RLS-scoped to the authenticated user. The plan_id is
 * additionally verified to belong to the user (defense in depth — RLS
 * on creative_cohort_drafts would catch this too).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  reconcileStatuses,
  validateCreative,
} from "@/lib/ads/cohortDraft/cohortDraftShape";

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

    const { data: draft, error } = await supabase
      .from("creative_cohort_drafts")
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      console.error("[cohort-drafts GET]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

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
    const reconciled = reconcileStatuses(creatives);

    const { data, error } = await supabase
      .from("creative_cohort_drafts")
      .upsert(
        {
          plan_id: planId,
          user_id: user.id,
          creatives: reconciled,
          locked_state: locked_state && typeof locked_state === "object" ? locked_state : {},
        },
        { onConflict: "plan_id" },
      )
      .select("id, plan_id, user_id, creatives, locked_state, created_at, updated_at")
      .single();

    if (error) {
      console.error("[cohort-drafts PUT]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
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

    const { error } = await supabase
      .from("creative_cohort_drafts")
      .delete()
      .eq("plan_id", planId)
      .eq("user_id", user.id);

    if (error) {
      console.error("[cohort-drafts DELETE]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("[cohort-drafts DELETE] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to delete draft" }, { status: 500 });
  }
}
