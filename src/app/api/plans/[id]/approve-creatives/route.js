/**
 * POST /api/plans/:id/approve-creatives — Approve the assigned ad creatives.
 * Transitions status: approved → creatives_approved. Idempotent (re-hits from
 * creatives_approved are a no-op). The Launch Review page becomes available
 * once this succeeds.
 *
 * Gate: at least one generated_ads row must exist for the plan. The wizard
 * footer disables the button when creatives_ready is false, but we belt-and-
 * suspenders here too so direct API hits can't skip the readiness check.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, status, campaign_entity_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    if (existing.status === "creatives_approved") {
      return NextResponse.json({ success: true, status: existing.status });
    }
    if (existing.status !== "approved") {
      return NextResponse.json(
        { error: `Creatives cannot be approved from status "${existing.status}".` },
        { status: 400 },
      );
    }

    const { count: adCount, error: countErr } = await supabase
      .from("generated_ads")
      .select("id", { count: "exact", head: true })
      .eq("plan_id", id);
    if (countErr) {
      return NextResponse.json({ error: "Failed to verify creatives" }, { status: 500 });
    }
    if (!adCount || adCount === 0) {
      return NextResponse.json(
        { error: "Assign at least one image to each ad set before approving creatives." },
        { status: 422 },
      );
    }

    const { data: updated, error: updateErr } = await supabase
      .from("campaign_plans")
      .update({ status: "creatives_approved", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json({ error: "Failed to approve creatives" }, { status: 500 });
    }

    // The campaigns table mirrors plan lifecycle for the campaigns list. The
    // existing "approved" pill covers both approved + creatives_approved.
    if (existing.campaign_entity_id) {
      await supabase
        .from("campaigns")
        .update({ status: "approved" })
        .eq("id", existing.campaign_entity_id);
    }

    return NextResponse.json({ success: true, plan: updated });
  } catch (err) {
    console.error("[plans/approve-creatives]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
