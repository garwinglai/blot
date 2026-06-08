/**
 * POST /api/referrals/invite  Body: { email }
 * Emails a friend the current user's referral link. The reward is granted later,
 * when the invited friend subscribes to Pro (see grantReferralReward).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { sendReferralInviteEmail } from "@/services/email";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  const { user, error: authError } = await getAuthUser();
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

  const result = await sendReferralInviteEmail({ to, link, fromName: user.email });
  if (!result?.success) {
    return NextResponse.json({ error: result?.error || "Couldn't send the invite." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
