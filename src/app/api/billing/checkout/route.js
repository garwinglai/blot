/**
 * POST /api/billing/checkout
 * Body: { type: "subscription" | "topup", plan?, interval?, amountUsd? }
 * Creates a Stripe Checkout Session and returns its URL. The subscription grant
 * happens on invoice.paid; top-up credits on checkout.session.completed.
 *
 * `interval` picks monthly vs semi-annual billing. It only changes WHAT STRIPE
 * CHARGES — credits still land monthly either way (see BILLING_INTERVALS in
 * creditConfig.js).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import {
  PAID_PLAN_IDS,
  BILLING_INTERVALS,
  priceOptionFor,
  canPurchaseCredits,
  TOPUP_MIN_USD,
  TOPUP_MAX_USD,
  creditsForTopupUsd,
} from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

async function getOrCreateCustomer(stripe, admin, userId, email) {
  const { data: uc } = await admin
    .from("user_credits").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (uc?.stripe_customer_id) return uc.stripe_customer_id;

  const customer = await stripe.customers.create({ email, metadata: { userId } });
  await admin
    .from("user_credits")
    .upsert({ user_id: userId, stripe_customer_id: customer.id }, { onConflict: "user_id" });
  return customer.id;
}

export async function POST(request) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return NextResponse.json({ error: "Billing is not configured yet." }, { status: 503 });
  }

  // `plan` selects which subscription price to buy (defaults to pro for back-compat
  // with the single-plan client). Only paid plans are checkout-able. `interval`
  // defaults to monthly so an older client that doesn't send it is unaffected.
  const { type, amountUsd, plan = "pro", interval = "monthly" } = await request.json();
  const admin = createAdminClient();

  const customerId = await getOrCreateCustomer(stripe, admin, user.id, user.email);

  // Embedded checkout — the payment form renders inline on our page (no redirect
  // to checkout.stripe.com). `redirect_on_completion: never` keeps the user here;
  // completion is handled client-side and credits are granted by the webhook.
  const common = {
    ui_mode: "embedded",
    redirect_on_completion: "never",
    customer: customerId,
    client_reference_id: user.id,
    // Card only — drops Link, wallets, and the phone/save-info fields they add,
    // keeping the embedded form short enough to fit without scrolling.
    payment_method_types: ["card"],
  };

  let session;
  if (type === "subscription") {
    if (!PAID_PLAN_IDS.includes(plan)) {
      return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
    }
    if (!BILLING_INTERVALS.includes(interval)) {
      return NextResponse.json({ error: "Invalid billing interval." }, { status: 400 });
    }
    const option = priceOptionFor(plan, interval);
    if (!option?.stripePriceId) {
      return NextResponse.json({ error: "Subscription price not configured." }, { status: 503 });
    }
    session = await stripe.checkout.sessions.create({
      ...common,
      mode: "subscription",
      line_items: [{ price: option.stripePriceId, quantity: 1 }],
      // Stamp the plan + interval on the subscription so the webhook can resolve them
      // even before the price→plan map is consulted (belt-and-suspenders with
      // planForStripePrice / intervalForStripePrice).
      subscription_data: { metadata: { userId: user.id, plan, interval } },
      metadata: { userId: user.id, type: "subscription", plan, interval },
    });
  } else if (type === "topup") {
    // Subscribers only — see canPurchaseCredits for why. Enforced HERE, not just
    // by hiding the button: the client can call this endpoint directly, and this
    // is the only place a charge is actually created.
    const { data: uc } = await admin
      .from("user_credits")
      .select("plan, subscription_status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!canPurchaseCredits({ plan: uc?.plan, subscriptionStatus: uc?.subscription_status })) {
      return NextResponse.json(
        {
          error: "subscription_required",
          message: "Adding credits is for subscribers. Choose a plan to unlock it.",
        },
        { status: 403 },
      );
    }

    const amt = Number(amountUsd);
    if (!Number.isFinite(amt) || amt < TOPUP_MIN_USD || amt > TOPUP_MAX_USD) {
      return NextResponse.json(
        { error: `Top-up must be between $${TOPUP_MIN_USD} and $${TOPUP_MAX_USD}.` },
        { status: 400 }
      );
    }
    const credits = creditsForTopupUsd(amt);
    session = await stripe.checkout.sessions.create({
      ...common,
      mode: "payment",
      // Inline price — no fixed Stripe product needed for top-ups.
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: `${credits.toLocaleString()} Blot credits` },
            unit_amount: Math.round(amt * 100),
          },
          quantity: 1,
        },
      ],
      metadata: { userId: user.id, type: "topup", credits: String(credits) },
      payment_intent_data: { metadata: { userId: user.id, type: "topup", credits: String(credits) } },
    });
  } else {
    return NextResponse.json({ error: "Invalid checkout type." }, { status: 400 });
  }

  return NextResponse.json({ clientSecret: session.client_secret, sessionId: session.id });
}
