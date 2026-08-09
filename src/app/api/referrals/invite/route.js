/**
 * POST /api/referrals/invite  Body: { email }
 * Emails a friend the current user's referral link. The friend is rewarded when
 * they subscribe to any paid plan (grantReferralFriendReward); the sender's half
 * follows after the hold (releaseMaturedReferralRewards).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { sendReferralInviteEmail } from "@/services/email";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { email } = await request.json();
  const to = (email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) {
    return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  }
  if (to === (user.email || "").toLowerCase()) {
    return NextResponse.json({ error: "That's your own email." }, { status: 400 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const link = `${appUrl}/?ref=${user.id}`;

  // The sender's BUSINESS is who the recipient actually recognizes — an email
  // address they may never have seen means nothing to them. Falls back to the
  // address only when the brand kit has no name yet.
  const { data: business } = await supabase
    .from("business_profiles")
    .select("business_name")
    .eq("user_id", user.id)
    .maybeSingle();

  const result = await sendReferralInviteEmail({
    to,
    link,
    fromName: business?.business_name?.trim() || user.email,
    fromEmail: user.email,
  });
  if (!result?.success) {
    return NextResponse.json({ error: result?.error || "Couldn't send the invite." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
