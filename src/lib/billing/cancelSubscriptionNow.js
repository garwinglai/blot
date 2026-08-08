/**
 * Cancel the paid subscription IMMEDIATELY, with no period-end grace.
 *
 * This is the account-deletion path, and it is deliberately different from
 * scheduleCancellation: that one sets cancel_at_period_end so the user keeps
 * the access they paid for. Here the account is about to stop existing, so a
 * subscription left running to period end would belong to nobody — and the
 * invoice.paid webhook would keep firing against a deleted user.
 *
 * Callers MUST treat { ok: false } as fatal and abort the deletion. Deleting the
 * account while the subscription survives is the exact failure this prevents:
 * the customer keeps getting billed with no account left to cancel from.
 *
 * Returns { ok: true, canceled } or { ok: false, error }.
 */

import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";

export async function cancelSubscriptionNow(userId) {
  if (!userId) return { ok: false, error: "no_user" };
  const admin = createAdminClient();

  const { data: uc } = await admin
    .from("user_credits")
    .select("stripe_subscription_id")
    .eq("user_id", userId)
    .maybeSingle();

  // Never subscribed, or comped with no Stripe subscription. Nothing to stop, and
  // Stripe is never touched — so this stays safe when billing isn't configured.
  if (!uc?.stripe_subscription_id) return { ok: true, canceled: false };

  try {
    const stripe = getStripe();
    const sub = await stripe.subscriptions.retrieve(uc.stripe_subscription_id);

    // Already ended. Canceling a canceled subscription throws, and there's
    // nothing left to stop.
    if (sub.status === "canceled") return { ok: true, canceled: false };

    // A pending plan change makes the subscription schedule-managed, and Stripe
    // rejects a direct cancel on those. Release the schedule first, same as
    // scheduleCancellation does.
    if (sub.schedule) await stripe.subscriptionSchedules.release(sub.schedule);

    await stripe.subscriptions.cancel(uc.stripe_subscription_id);
    return { ok: true, canceled: true };
  } catch (err) {
    console.error("[billing] cancelSubscriptionNow failed:", err.message);
    return { ok: false, error: "stripe" };
  }
}
