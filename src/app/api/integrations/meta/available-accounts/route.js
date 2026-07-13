/**
 * List selectable Meta ad accounts (no side effects)
 * POST /api/integrations/meta/available-accounts  { planId? }
 *
 * Embedded signup writes ONE user_integrations row per granted ad account, so a
 * multi-account user has several active rows (metadata.ad_accounts is empty in
 * that model). Read the accounts off the rows via listMetaAdAccounts — the same
 * source /accounts and chat use — never .maybeSingle(), which errors on multiple
 * rows and made this picker read "not connected." When a planId is given, the
 * current account is the one pinned onto that plan; otherwise it's the account
 * push would resolve by default (the first connected one).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { listMetaAdAccounts } from "@/lib/utils/getMetaAdAccounts";
import { getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { planId = null } = await request.json().catch(() => ({}));

    const { accounts, error: listError } = await listMetaAdAccounts(supabase, user.id);
    if (listError) {
      return NextResponse.json({ error: listError }, { status: 500 });
    }

    // Current = the account pinned to this plan, else the default push resolves
    // (first connected account). Only surface a pin the user actually has.
    let currentAccountId = accounts[0]?.id || null;
    if (planId) {
      const { data: plan } = await supabase
        .from("campaign_plans")
        .select("plan_data")
        .eq("id", planId)
        .eq("user_id", user.id)
        .maybeSingle();
      const pinned = getPlanAdAccountId(plan?.plan_data);
      if (pinned && accounts.some((a) => a.id === pinned)) currentAccountId = pinned;
    }

    return NextResponse.json({ accounts, currentAccountId });
  } catch (err) {
    console.error("[available-accounts] error:", err);
    return NextResponse.json({ error: "Failed to load accounts" }, { status: 500 });
  }
}
