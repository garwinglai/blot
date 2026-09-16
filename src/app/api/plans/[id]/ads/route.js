/**
 * Ads on a plan — the manual "Add ad" / "Remove ad" surface on the Ads page.
 *
 * POST   /api/plans/:id/ads          Body: { ad_set_index? }
 *   Appends one empty ad box to that ad set, bumps the plan's ad count, and
 *   records the change in the edit ledger.
 *
 * DELETE /api/plans/:id/ads          Body: { ad_index } | { to_count }
 *   Removes one ad, or (Undo) trims un-built boxes back down to a count.
 *
 * PATCH  /api/plans/:id/ads          Body: { ad_index, ad_set_index }
 *   Moves one ad into another ad set. The ad count does not change, so it returns
 *   only { draft, ad_index, ad_set_index, moved }.
 *
 * Both return { draft, plan, edit_ledger, ... } so the client can update the
 * cohort cache, the plan cache, and the chat's ledger card from one round trip.
 * All the actual work lives in lib/ads/cohortDraft/manualAdEdit so the `add_ad`
 * chat tool takes the identical path.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { addAdToPlan, moveAdToAdSet, removeAdsFromPlan } from "@/lib/ads/cohortDraft/manualAdEdit";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ERROR_STATUS = {
  plan_not_found: 404,
  plan_already_pushed: 409,
  ad_not_found: 404,
  ad_set_not_found: 404,
};

async function readBody(request) {
  try {
    return (await request.json()) || {};
  } catch {
    return {};
  }
}

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    if (!id || !UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const body = await readBody(request);
    const result = await addAdToPlan({
      supabase,
      userId: user.id,
      planId: id,
      adSetIndex: Number.isInteger(body.ad_set_index) ? body.ad_set_index : 0,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: ERROR_STATUS[result.error] || 400 });
    }

    return NextResponse.json({
      draft: result.draft,
      plan: result.plan,
      edit_ledger: result.editLedger,
      ad_index: result.adIndex,
      ad_set_index: result.adSetIndex,
      ad_count: result.adCount,
      // false → the ad saved but the plan's ad count didn't move, so no ledger
      // row either. Not an error: the ad is real and the click stands.
      count_synced: result.countSynced,
    });
  } catch (err) {
    console.error("[plans/ads POST]", err);
    return NextResponse.json({ error: err?.message || "Failed to add ad" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    if (!id || !UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const body = await readBody(request);
    const adIndex = Number.isInteger(body.ad_index) ? body.ad_index : null;
    const toCount = Number.isInteger(body.to_count) ? body.to_count : null;
    if (adIndex == null && toCount == null) {
      return NextResponse.json({ error: "ad_index or to_count required" }, { status: 400 });
    }

    const result = await removeAdsFromPlan({
      supabase,
      userId: user.id,
      planId: id,
      adIndex,
      toCount,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: ERROR_STATUS[result.error] || 400 });
    }

    return NextResponse.json({
      draft: result.draft,
      plan: result.plan,
      edit_ledger: result.editLedger,
      removed: result.removed,
      ad_count: result.adCount,
      count_synced: result.countSynced,
    });
  } catch (err) {
    console.error("[plans/ads DELETE]", err);
    return NextResponse.json({ error: err?.message || "Failed to remove ad" }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    if (!id || !UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    const body = await readBody(request);
    if (!Number.isInteger(body.ad_index) || !Number.isInteger(body.ad_set_index)) {
      return NextResponse.json({ error: "ad_index and ad_set_index required" }, { status: 400 });
    }

    const result = await moveAdToAdSet({
      supabase,
      userId: user.id,
      planId: id,
      adIndex: body.ad_index,
      adSetIndex: body.ad_set_index,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: ERROR_STATUS[result.error] || 400 });
    }

    return NextResponse.json({
      draft: result.draft,
      ad_index: result.adIndex,
      ad_set_index: result.adSetIndex,
      moved: result.moved,
    });
  } catch (err) {
    console.error("[plan/ads] move failed:", err?.message);
    return NextResponse.json({ error: err?.message || "Failed to move ad" }, { status: 500 });
  }
}
