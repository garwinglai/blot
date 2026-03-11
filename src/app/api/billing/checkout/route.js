/**
 * POST /api/billing/checkout
 * Creates a Stripe Checkout session for the given plan.
 * Returns { url } for client-side redirect.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { stripe } from "@/services/stripe";
import { getPlan } from "@/data/plans";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { planId } = await request.json();
    const plan = getPlan(planId);

    if (!plan) {
      return Response.json({ error: "Invalid plan" }, { status: 400 });
    }

    // Look up or create Stripe customer
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .single();

    let customerId = profile?.stripe_customer_id;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { supabase_user_id: user.id },
      });
      customerId = customer.id;

      await supabase
        .from("user_profiles")
        .update({ stripe_customer_id: customerId })
        .eq("user_id", user.id);
    }

    // Determine the Stripe price — trials use the convertsTo plan's price
    const targetPlan = plan.isTrialPlan ? getPlan(plan.convertsTo) : plan;
    const priceId = targetPlan.stripePriceId;

    if (!priceId) {
      return Response.json({ error: "Stripe price not configured for this plan" }, { status: 500 });
    }

    const origin = request.headers.get("origin") || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    const sessionParams = {
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/settings?tab=billing&checkout=success`,
      cancel_url: `${origin}/settings?tab=billing&checkout=cancel`,
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          selected_plan_id: planId,
        },
      },
    };

    // Add trial period for trial plans
    if (plan.isTrialPlan && plan.trialDays > 0) {
      sessionParams.subscription_data.trial_period_days = plan.trialDays;
      sessionParams.payment_method_collection = "always";
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    return Response.json({ url: session.url });
  } catch (error) {
    console.error("Checkout error:", error);
    return Response.json({ error: "Failed to create checkout session" }, { status: 500 });
  }
}
