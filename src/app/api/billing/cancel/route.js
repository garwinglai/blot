/**
 * POST /api/billing/cancel — cancel the user's Pro subscription immediately.
 *
 * Cancels the live Stripe subscription, then forfeits the remaining plan
 * (expiring) credits and drops the user to free. Purchased credits are untouched.
 * Idempotent with the customer.subscription.deleted webhook — both call
 * markSubscriptionCanceled, so running twice is a no-op.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { markSubscriptionCanceled } from "@/lib/billing/credits";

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

  // Cancel the live Stripe subscription (best-effort — reconcile our state even if
  // it's already gone on Stripe's side).
  if (uc?.stripe_subscription_id) {
    try {
      const stripe = getStripe();
      await stripe.subscriptions.cancel(uc.stripe_subscription_id);
    } catch (err) {
      console.error("[billing/cancel] stripe cancel failed:", err.message);
    }
  }

  await markSubscriptionCanceled(user.id);

  return NextResponse.json({ ok: true });
}
