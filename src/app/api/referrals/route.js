/**
 * GET /api/referrals — the current user's referral history: each friend who
 * signed up via their link, that friend's current plan, and whether the referral
 * reward was earned (the friend went Pro). Totals the credits earned.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import {
  LIVE_SUB_STATUSES,
  planById,
  REFERRAL_REWARD,
  REFERRAL_HOLD_DAYS,
} from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: refs } = await admin
    .from("referrals")
    .select("referred_user_id, status, reward_credits, created_at")
    .eq("referrer_id", user.id)
    .order("created_at", { ascending: false });

  const rows = refs || [];
  const ids = rows.map((r) => r.referred_user_id);

  // Current plan of each referred friend.
  let planMap = {};
  // When each friend first paid — the hold runs from there, so it's what turns
  // a `qualifying` row into a real date the referrer can plan around instead of
  // an unexplained blank in the Earned column.
  let paidAtMap = {};
  if (ids.length) {
    const [{ data: ucs }, { data: pays }] = await Promise.all([
      admin.from("user_credits").select("user_id, plan, subscription_status").in("user_id", ids),
      admin
        .from("payments")
        .select("user_id, created_at")
        .in("user_id", ids)
        .eq("type", "subscription")
        .order("created_at", { ascending: true }),
    ]);
    planMap = Object.fromEntries((ucs || []).map((u) => [u.user_id, u]));
    for (const p of pays || []) {
      if (!paidAtMap[p.user_id]) paidAtMap[p.user_id] = p.created_at;
    }
  }

  let totalEarned = 0;
  const referrals = [];
  for (const r of rows) {
    let email = "—";
    try {
      const { data } = await admin.auth.admin.getUserById(r.referred_user_id);
      if (data?.user?.email) email = data.user.email;
    } catch {
      // Deleted user or lookup failure — leave the placeholder.
    }
    const uc = planMap[r.referred_user_id];
    // Label the friend's ACTUAL plan. This used to collapse to "Pro" or "Free",
    // which printed "Free" beside a paid-out reward for every friend on Light —
    // the payout has always covered any paid plan.
    const paying = LIVE_SUB_STATUSES.includes(uc?.subscription_status);
    const plan = paying && uc?.plan ? planById(uc.plan).label : "Free";
    const earned = r.status === "rewarded";
    if (earned) totalEarned += r.reward_credits || 0;

    // Days left on the hold, for a friend who has paid but not yet matured.
    // Floored at 0 rather than going negative: between maturity and the next
    // cron run the honest answer is "any time now", not "-1 days".
    let holdDaysLeft = null;
    if (r.status === "qualifying" && paidAtMap[r.referred_user_id]) {
      const elapsed = Date.now() - new Date(paidAtMap[r.referred_user_id]).getTime();
      holdDaysLeft = Math.max(0, Math.ceil((REFERRAL_HOLD_DAYS * 86400000 - elapsed) / 86400000));
    }

    referrals.push({
      email,
      plan,
      earned,
      credits: earned ? r.reward_credits || 0 : REFERRAL_REWARD,
      status: r.status,
      holdDaysLeft,
    });
  }

  return NextResponse.json({ totalEarned, referrals });
}
