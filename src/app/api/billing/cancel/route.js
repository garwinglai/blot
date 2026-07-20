/**
 * POST /api/billing/cancel — schedule the paid subscription to end at period end.
 *
 * The user keeps plan access and their remaining plan credits for the rest of the
 * billing period they already paid for. Stripe stops billing (cancel_at_period_end)
 * and, when the period actually ends, fires customer.subscription.deleted — that's
 * where markSubscriptionCanceled drops the user to free and forfeits leftover plan
 * credits. Purchased credits are never touched.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { scheduleCancellation } from "@/lib/billing/scheduleCancellation";

export const runtime = "nodejs";

export async function POST() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await scheduleCancellation(user.id, user.email);
  if (!result.ok) {
    return NextResponse.json({ error: "Couldn't cancel right now. Please try again." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
