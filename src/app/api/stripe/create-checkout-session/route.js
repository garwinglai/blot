/**
 * Create Stripe Checkout Session
 * 
 * POST /api/stripe/create-checkout-session
 * 
 * Creates a Stripe Checkout session for subscription plans (starter, pro, business)
 */

import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2024-11-20.acacia",
});

export async function POST(request) {
  try {
    // Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized - Please sign in" },
        { status: 401 }
      );
    }

    // Parse request body to get plan
    const body = await request.json();
    const { plan = "starter" } = body; // 'starter', 'pro', or 'business'

    // Map plan to Stripe Price ID
    // Supports both new naming (STRIPE_PRICE_ID_STARTER, etc.) and legacy (STRIPE_PRICE_ID_BASE)
    const priceIdMap = {
      starter: process.env.STRIPE_PRICE_ID_STARTER,
      pro: process.env.STRIPE_PRICE_ID_PRO || process.env.STRIPE_PRICE_ID_BASE, // Fallback to legacy BASE
      business: process.env.STRIPE_PRICE_ID_BUSINESS,
    };

    const priceId = priceIdMap[plan];
    if (!priceId) {
      console.error("❌ Missing Stripe Price ID for plan:", plan);
      console.error("Available plans in map:", Object.keys(priceIdMap));
      console.error("Environment variables:", {
        starter: process.env.STRIPE_PRICE_ID_STARTER ? "set" : "missing",
        pro: process.env.STRIPE_PRICE_ID_PRO ? "set" : process.env.STRIPE_PRICE_ID_BASE ? "using BASE (legacy)" : "missing",
        business: process.env.STRIPE_PRICE_ID_BUSINESS ? "set" : "missing",
      });
      
      return NextResponse.json(
        { 
          error: "Invalid plan selected or Stripe Price ID not configured",
          details: `Price ID for plan "${plan}" is not set. Please configure STRIPE_PRICE_ID_${plan.toUpperCase()} in your environment variables. You need to create separate Stripe Price IDs for each plan (starter, pro, business) in your Stripe Dashboard.`
        },
        { status: 400 }
      );
    }

    // Check if user already has an active subscription
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("stripe_customer_id, subscription_plan, subscription_status")
      .eq("user_id", user.id)
      .single();

    // Allow upgrade/downgrade, but prevent duplicate active subscriptions
    if (profile?.subscription_plan === plan && profile?.subscription_status === "active") {
      return NextResponse.json(
        { error: `You already have an active ${plan} subscription` },
        { status: 400 }
      );
    }

    // Get or create Stripe customer
    let customerId = profile?.stripe_customer_id;

    if (!customerId) {
      console.log("Creating new Stripe customer...");
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: {
          supabase_user_id: user.id,
        },
      });
      customerId = customer.id;

      // Save customer ID to database
      await supabase
        .from("user_profiles")
        .update({ stripe_customer_id: customerId })
        .eq("user_id", user.id);

      console.log("✅ Stripe customer created:", customerId);
    }

    // Create Checkout Session
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      success_url: `${process.env.NEXT_PUBLIC_APP_URL}/billing?upgrade=success`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/billing?upgrade=canceled`,
      metadata: {
        user_id: user.id,
        plan: plan,
      },
      subscription_data: {
        metadata: {
          user_id: user.id,
          plan: plan,
        },
      },
    });

    console.log("✅ Checkout session created:", session.id, "for plan:", plan);

    return NextResponse.json({
      success: true,
      sessionId: session.id,
      url: session.url,
    });
  } catch (error) {
    console.error("❌ Stripe checkout error:", error);
    return NextResponse.json(
      {
        error: "Failed to create checkout session",
        details: error.message,
      },
      { status: 500 }
    );
  }
}
