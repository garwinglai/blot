/**
 * Ad sets on a plan.
 *
 * DELETE /api/plans/:id/ad-sets     Body: { ad_set_index }
 *   Removes the ad set AND the ads inside it, re-splits the budget across the
 *   sets that remain, moves the plan's ad count, and records the change in the
 *   edit ledger.
 *
 * ⚠️ IT IS A ROUTE, NOT A CLIENT-SIDE PATCH, BECAUSE IT SPANS TWO ROWS. The ad
 * set lives on campaign_plans.plan_data and its ads live on
 * creative_cohort_drafts.creatives; the page used to PATCH only the first, which
 * is how deleted ads came back under a different ad set. Both writes are ordered
 * in one place (lib/ads/cohortDraft/manualAdEdit) so no caller can do half of it.
 *
 * Returns { draft, plan, edit_ledger, ... } — the same envelope as the ads route,
 * so broadcastPlanAdsUpdate fans it out to every cache in one round trip.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { removeAdSetFromPlan } from "@/lib/ads/cohortDraft/manualAdEdit";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ERROR_STATUS = {
  plan_not_found: 404,
  plan_already_pushed: 409,
  ad_set_not_found: 404,
  last_ad_set: 409,
  plan_write_failed: 500,
};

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

    const body = await request.json().catch(() => ({}));
    if (!Number.isInteger(body?.ad_set_index)) {
      return NextResponse.json({ error: "ad_set_index required" }, { status: 400 });
    }

    const result = await removeAdSetFromPlan({
      supabase,
      userId: user.id,
      planId: id,
      adSetIndex: body.ad_set_index,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: ERROR_STATUS[result.error] || 400 });
    }

    return NextResponse.json({
      draft: result.draft,
      plan: result.plan,
      edit_ledger: result.editLedger,
      removed_ad_set_index: result.removedAdSetIndex,
      removed_ads: result.removedAds,
      ad_count: result.adCount,
    });
  } catch (err) {
    console.error("[plans/ad-sets DELETE]", err);
    return NextResponse.json({ error: err?.message || "Failed to remove ad set" }, { status: 500 });
  }
}
