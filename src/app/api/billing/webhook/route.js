/**
 * POST /api/billing/webhook
 * Stripe webhook handler for subscription lifecycle events.
 * Uses raw body for signature verification and admin Supabase client (bypasses RLS).
 */

import { stripe } from "@/services/stripe";
import { createAdminClient } from "@/services/database/admin";
import { getPlan } from "@/data/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Safely convert a Stripe unix timestamp to ISO string, or null if missing. */
function toISO(ts) {
  if (!ts) return null;
  const d = new Date(ts * 1000);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export async function POST(request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");

  let event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature verification failed:", err.message);
    return new Response(`Webhook Error: ${err.message}`, { status: 400 });
  }

  const supabase = createAdminClient();

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event.data.object, supabase);
        break;

      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event.data.object, supabase);
        break;

      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event.data.object, supabase);
        break;

      case "invoice.payment_failed":
        await handlePaymentFailed(event.data.object, supabase);
        break;

      default:
        console.log(`[Webhook] Unhandled event: ${event.type}`);
    }
  } catch (err) {
    console.error(`[Webhook] Error handling ${event.type}:`, err);
    return new Response("Webhook handler error", { status: 500 });
  }

  return new Response("ok", { status: 200 });
}

// ── Event handlers ──────────────────────────────────────────────────

async function handleCheckoutCompleted(session, supabase) {
  const customerId = session.customer;
  const subscriptionId = session.subscription;

  if (!subscriptionId) return; // one-time payment, not subscription

  // Fetch full subscription from Stripe
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const userId = subscription.metadata?.supabase_user_id;
  const selectedPlanId = subscription.metadata?.selected_plan_id;

  if (!userId) {
    console.error("[Webhook] No supabase_user_id in subscription metadata");
    return;
  }

  const plan = getPlan(selectedPlanId);
  const isTrialing = subscription.status === "trialing";

  // Update user_profiles
  const profileUpdate = {
    stripe_customer_id: customerId,
    stripe_subscription_id: subscriptionId,
    subscription_status: subscription.status,
    subscription_plan: plan.isTrialPlan ? plan.convertsTo : selectedPlanId,
  };

  if (isTrialing && plan.isTrialPlan) {
    profileUpdate.trial_plan = selectedPlanId;
    profileUpdate.trial_started_at = toISO(subscription.trial_start);
    profileUpdate.trial_ends_at = toISO(subscription.trial_end);
  }

  await supabase
    .from("user_profiles")
    .update(profileUpdate)
    .eq("user_id", userId);

  // Upsert subscriptions table
  const priceItem = subscription.items?.data?.[0];
  await supabase
    .from("subscriptions")
    .upsert({
      user_id: userId,
      stripe_subscription_id: subscriptionId,
      stripe_customer_id: customerId,
      stripe_price_id: priceItem?.price?.id || "",
      plan_name: plan.isTrialPlan ? plan.convertsTo : selectedPlanId,
      status: subscription.status,
      base_price: priceItem?.price?.unit_amount ? priceItem.price.unit_amount / 100 : 0,
      current_period_start: toISO(subscription.current_period_start),
      current_period_end: toISO(subscription.current_period_end),
      cancel_at_period_end: subscription.cancel_at_period_end,
      metadata: { selected_plan_id: selectedPlanId },
    }, { onConflict: "stripe_subscription_id" });

  console.log(`[Webhook] Checkout completed for user ${userId}, plan: ${selectedPlanId}`);
}

async function handleSubscriptionUpdated(subscription, supabase) {
  const userId = subscription.metadata?.supabase_user_id;
  if (!userId) return;

  const selectedPlanId = subscription.metadata?.selected_plan_id;
  const plan = selectedPlanId ? getPlan(selectedPlanId) : null;

  const profileUpdate = {
    subscription_status: subscription.status,
    stripe_subscription_id: subscription.id,
  };

  // If trial ended (status went from trialing to active), set paid plan and clear trial fields
  if (subscription.status === "active" && plan?.isTrialPlan) {
    profileUpdate.subscription_plan = plan.convertsTo;
    profileUpdate.trial_plan = null;
    profileUpdate.trial_ends_at = null;
  } else if (!plan?.isTrialPlan && selectedPlanId) {
    profileUpdate.subscription_plan = selectedPlanId;
  }

  await supabase
    .from("user_profiles")
    .update(profileUpdate)
    .eq("user_id", userId);

  // Update subscriptions table
  const priceItem = subscription.items?.data?.[0];
  await supabase
    .from("subscriptions")
    .update({
      status: subscription.status,
      current_period_start: toISO(subscription.current_period_start),
      current_period_end: toISO(subscription.current_period_end),
      cancel_at_period_end: subscription.cancel_at_period_end,
      canceled_at: toISO(subscription.canceled_at),
    })
    .eq("stripe_subscription_id", subscription.id);

  console.log(`[Webhook] Subscription updated for user ${userId}: ${subscription.status}`);
}

async function handleSubscriptionDeleted(subscription, supabase) {
  const userId = subscription.metadata?.supabase_user_id;
  if (!userId) return;

  await supabase
    .from("user_profiles")
    .update({
      subscription_status: "canceled",
      subscription_plan: "free_trial_week",
      stripe_subscription_id: null,
      trial_plan: null,
      trial_ends_at: null,
    })
    .eq("user_id", userId);

  await supabase
    .from("subscriptions")
    .update({ status: "canceled" })
    .eq("stripe_subscription_id", subscription.id);

  console.log(`[Webhook] Subscription deleted for user ${userId}`);
}

async function handlePaymentFailed(invoice, supabase) {
  const customerId = invoice.customer;

  // Find user by stripe_customer_id
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("user_id")
    .eq("stripe_customer_id", customerId)
    .single();

  if (!profile) return;

  await supabase
    .from("user_profiles")
    .update({ subscription_status: "past_due" })
    .eq("user_id", profile.user_id);

  console.log(`[Webhook] Payment failed for user ${profile.user_id}`);
}
