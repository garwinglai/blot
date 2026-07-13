/**
 * Select Meta Ad Account for a plan
 * POST /api/integrations/meta/select-account  { adAccountId, planId? }
 *
 * A user with several connected accounts has one active user_integrations row
 * per account, so "selecting" an account is not a row mutation — the account
 * already exists as a row. It's a choice of which account THIS campaign runs on,
 * so we pin it onto the plan (plan_data.ad_account_id). Push honors that pin and
 * never re-picks — the approved plan is the contract, mirroring the pixel pin.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { listMetaAdAccounts } from "@/lib/utils/getMetaAdAccounts";
import { pinPlanAdAccount } from "@/lib/ads/plan/planAccessors";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { adAccountId, planId = null } = await request.json();
    if (!adAccountId) {
      return NextResponse.json({ error: "Ad account ID is required" }, { status: 400 });
    }

    // Validate against the accounts the user actually has connected (rows),
    // not the legacy metadata.ad_accounts array (empty in the row-per-account
    // model) so a stale/foreign id can't be pinned.
    const { accounts, error: listError } = await listMetaAdAccounts(supabase, user.id);
    if (listError) {
      return NextResponse.json({ error: listError }, { status: 500 });
    }
    const selected = accounts.find((a) => a.id === adAccountId);
    if (!selected) {
      return NextResponse.json({ error: "Invalid ad account selection" }, { status: 400 });
    }

    if (!planId) {
      return NextResponse.json({ error: "planId is required to pin an ad account" }, { status: 400 });
    }

    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("id, plan_data")
      .eq("id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!plan?.plan_data) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    const { error: updateError } = await supabase
      .from("campaign_plans")
      .update({ plan_data: pinPlanAdAccount(plan.plan_data, adAccountId) })
      .eq("id", planId)
      .eq("user_id", user.id);
    if (updateError) {
      console.error("[select-account] pin error:", updateError);
      return NextResponse.json({ error: "Failed to save selection" }, { status: 500 });
    }

    return NextResponse.json({ success: true, adAccountId, adAccountName: selected.name });
  } catch (err) {
    console.error("[select-account] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to select ad account" }, { status: 500 });
  }
}
