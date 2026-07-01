/**
 * GET /api/referrals — the current user's referral history: each friend who
 * signed up via their link, that friend's current plan, and whether the referral
 * reward was earned (the friend went Pro). Totals the credits earned.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";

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
  if (ids.length) {
    const { data: ucs } = await admin
      .from("user_credits").select("user_id, plan, subscription_status").in("user_id", ids);
    planMap = Object.fromEntries((ucs || []).map((u) => [u.user_id, u]));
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
    const isPro =
      uc?.plan === "pro" && (uc?.subscription_status === "active" || uc?.subscription_status === "canceling");
    const earned = r.status === "rewarded";
    if (earned) totalEarned += r.reward_credits || 0;
    referrals.push({ email, plan: isPro ? "Pro" : "Free", earned, credits: r.reward_credits || 0 });
  }

  return NextResponse.json({ totalEarned, referrals });
}
