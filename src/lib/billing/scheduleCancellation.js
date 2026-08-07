/**
 * Schedule the paid subscription to end at the current period's end and flag the
 * account "canceling" (keeps the plan + plan credits until then). Shared by the
 * cancel endpoint and the refund-request flow — a refund also cancels. Safe for comped
 * accounts with no Stripe subscription: it just flags the status.
 *
 * Returns { ok: true } or { ok: false, error } so callers can map it to a response.
 */

import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { sendSubscriptionCanceledEmail } from "@/services/email";

export async function scheduleCancellation(userId, email) {
  if (!userId) return { ok: false, error: "no_user" };
  const admin = createAdminClient();

  const { data: uc } = await admin
    .from("user_credits")
    .select("stripe_subscription_id, period_end, subscription_status")
    .eq("user_id", userId)
    .maybeSingle();
  const wasAlreadyCanceling = uc?.subscription_status === "canceling" || uc?.subscription_status === "canceled";

  // When access actually ends. `period_end` on our row is the CREDIT cycle (always
  // ~1 month), which equals the billing period on monthly but not on semi-annual —
  // that user keeps their plan until the 6-month term runs out. Stripe is the only
  // place that knows, so we take the date from the cancel response.
  let endsAt = uc?.period_end || null;

  if (uc?.stripe_subscription_id) {
    try {
      const stripe = getStripe();
      // A pending downgrade makes the subscription schedule-managed, and Stripe
      // rejects a direct cancel on those — release the schedule first so the
      // subscription is plain, then cancel at period end. (Canceling supersedes the
      // downgrade; the account drops to free when the period ends either way.)
      const sub = await stripe.subscriptions.retrieve(uc.stripe_subscription_id);
      if (sub.schedule) await stripe.subscriptionSchedules.release(sub.schedule);
      const canceling = await stripe.subscriptions.update(uc.stripe_subscription_id, {
        cancel_at_period_end: true,
      });
      // 2025+ API keeps current_period_end on the item; fall back for older versions.
      const end = canceling.items?.data?.[0]?.current_period_end ?? canceling.current_period_end;
      if (end) endsAt = new Date(end * 1000).toISOString();
    } catch (err) {
      console.error("[billing] scheduleCancellation stripe failed:", err.message);
      return { ok: false, error: "stripe" };
    }
  }

  // Keep access + credits until period end; the webhook finishes the cancellation
  // (drop to free, forfeit leftover plan credits) when the period actually ends.
  await admin
    .from("user_credits")
    .update({ subscription_status: "canceling", pending_plan: null, updated_at: new Date().toISOString() })
    .eq("user_id", userId);

  // Let the user know, but only on the first cancellation — a refund request from
  // an already-canceling account shouldn't fire a second "canceling" email.
  if (email && !wasAlreadyCanceling) {
    try {
      await sendSubscriptionCanceledEmail({ email, periodEnd: endsAt });
    } catch (e) {
      console.error("[billing] subscription-canceled email failed:", e?.message);
    }
  }

  return { ok: true };
}
