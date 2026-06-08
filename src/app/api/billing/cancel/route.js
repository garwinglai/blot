/**
 * POST /api/billing/cancel — schedule the Pro subscription to end at period end.
 *
 * The user keeps Pro access and their remaining plan credits for the rest of the
 * billing period they already paid for. Stripe stops billing (cancel_at_period_end)
 * and, when the period actually ends, fires customer.subscription.deleted — that's
 * where markSubscriptionCanceled drops the user to free and forfeits leftover plan
 * credits. Purchased credits are never touched.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";

export const runtime = "nodejs";

export async function POST() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: uc } = await admin
    .from("user_credits")
    .select("stripe_subscription_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (uc?.stripe_subscription_id) {
    try {
      const stripe = getStripe();
      await stripe.subscriptions.update(uc.stripe_subscription_id, { cancel_at_period_end: true });
    } catch (err) {
      console.error("[billing/cancel] stripe cancel-at-period-end failed:", err.message);
      return NextResponse.json({ error: "Couldn't cancel right now. Please try again." }, { status: 502 });
    }
  }

  // Flag it as canceling — access and credits stay until period end (the webhook
  // finishes the cancellation then).
  await admin
    .from("user_credits")
    .update({ subscription_status: "canceling", updated_at: new Date().toISOString() })
    .eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}
