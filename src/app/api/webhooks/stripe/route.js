/**
 * Stripe Webhook Handler
 * 
 * POST /api/webhooks/stripe
 * 
 * Handles Stripe webhook events for subscription lifecycle:
 * - checkout.session.completed: User completed payment
 * - customer.subscription.created: Subscription created
 * - customer.subscription.updated: Subscription changed
 * - customer.subscription.deleted: Subscription canceled
 * - invoice.payment_failed: Payment failed
 */

import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { PLAN_LIMITS } from "@/constants/plans";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2024-11-20.acacia",
});

export async function POST(request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");

  let event;

  try {
    // Verify webhook signature
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("❌ Webhook signature verification failed:", err.message);
    return NextResponse.json(
      { error: `Webhook Error: ${err.message}` },
      { status: 400 }
    );
  }

  console.log(`🔔 Webhook received: ${event.type}`);

  // Use service role client to bypass RLS (webhooks are server-side only)
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const userId = session.metadata.user_id;

        console.log("✅ Checkout completed for user:", userId);
        console.log("Session data:", {
          customer: session.customer,
          subscription: session.subscription,
          mode: session.mode,
        });

        // Get plan from session metadata
        const plan = session.metadata?.plan || "pro";
        const limit = PLAN_LIMITS[plan] || PLAN_LIMITS.free;

        // Update user profile with subscription info
        const { data: updateData, error: checkoutError } = await supabase
          .from("user_profiles")
          .update({
            stripe_customer_id: session.customer,
            stripe_subscription_id: session.subscription,
            subscription_plan: plan,
            subscription_status: "active",
            monthly_token_limit: limit, // Set the limit based on plan
          })
          .eq("user_id", userId)
          .select();

        if (checkoutError) {
          console.error("❌ Error updating profile after checkout:", checkoutError);
          throw checkoutError;
        }

        console.log("✅ User profile updated after checkout:", {
          userId,
          customerId: session.customer,
          subscriptionId: session.subscription,
          rowsUpdated: updateData?.length || 0,
        });

        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const subscription = event.data.object;
        const userId = subscription.metadata.user_id;

        console.log(
          `📝 Subscription ${event.type === "customer.subscription.created" ? "created" : "updated"} for user:`,
          userId
        );

        // Debug: Log subscription object
        console.log("Subscription data:", {
          id: subscription.id,
          status: subscription.status,
          current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end,
          metadata: subscription.metadata,
        });

        // Safely convert timestamps (they're Unix timestamps in seconds)
        const currentPeriodStart = subscription.current_period_start
          ? new Date(subscription.current_period_start * 1000).toISOString()
          : new Date().toISOString();

        const currentPeriodEnd = subscription.current_period_end
          ? new Date(subscription.current_period_end * 1000).toISOString()
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // Default: 30 days from now

        const canceledAt = subscription.canceled_at
          ? new Date(subscription.canceled_at * 1000).toISOString()
          : null;

        // Get plan and limit from subscription metadata
        const plan = subscription.metadata.plan || "pro";
        const limit = PLAN_LIMITS[plan] || PLAN_LIMITS.free;

        // Upsert subscription record
        const { error: subError } = await supabase
          .from("subscriptions")
          .upsert(
            {
              user_id: userId,
              stripe_subscription_id: subscription.id,
              stripe_customer_id: subscription.customer,
              stripe_price_id: subscription.items.data[0].price.id,
              plan_name: plan,
              monthly_token_limit: limit, // Set the limit based on plan
              status: subscription.status,
              base_price: subscription.items.data[0].price.unit_amount / 100,
              currency: subscription.currency,
              current_period_start: currentPeriodStart,
              current_period_end: currentPeriodEnd,
              cancel_at_period_end: subscription.cancel_at_period_end || false,
              canceled_at: canceledAt,
              metadata: subscription.metadata,
            },
            {
              onConflict: "stripe_subscription_id",
            }
          );

        if (subError) {
          console.error("❌ Error upserting subscription:", subError);
          throw subError;
        }

        console.log("✅ Subscription record saved");

        // Only update user profile if subscription is active
        // Don't update during intermediate states (incomplete, etc.)
        if (subscription.status === "active") {
          const { error: profileError } = await supabase
            .from("user_profiles")
            .update({
              stripe_subscription_id: subscription.id,
              subscription_plan: plan,
              subscription_status: "active",
              monthly_token_limit: limit, // Set the limit based on plan
            })
            .eq("user_id", userId);

          if (profileError) {
            console.error("❌ Error updating user profile:", profileError);
            throw profileError;
          }

          console.log("✅ User profile updated to active");
        } else {
          console.log(
            `ℹ️ Subscription status is ${subscription.status}, not updating user profile`
          );
        }

        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        const userId = subscription.metadata.user_id;

        console.log("🗑️ Subscription deleted for user:", userId);

        // Update user profile to free plan
        await supabase
          .from("user_profiles")
          .update({
            stripe_subscription_id: null,
            subscription_plan: "free",
            subscription_status: "canceled",
            monthly_token_limit: PLAN_LIMITS.free, // Reset to free tier limit
          })
          .eq("user_id", userId);

        // Update subscription record
        await supabase
          .from("subscriptions")
          .update({
            status: "canceled",
            canceled_at: new Date().toISOString(),
          })
          .eq("stripe_subscription_id", subscription.id);

        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        const subscription = await stripe.subscriptions.retrieve(
          invoice.subscription
        );
        const userId = subscription.metadata.user_id;

        console.log("💳 Payment failed for user:", userId);

        // Update status to past_due
        await supabase
          .from("user_profiles")
          .update({
            subscription_status: "past_due",
          })
          .eq("user_id", userId);

        break;
      }

      default:
        console.log(`ℹ️ Unhandled event type: ${event.type}`);
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("❌ Webhook handler error:", error);
    return NextResponse.json(
      { error: "Webhook handler failed", details: error.message },
      { status: 500 }
    );
  }
}

