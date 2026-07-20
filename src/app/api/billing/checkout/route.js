/**
 * POST /api/billing/checkout
 * Body: { type: "subscription" | "topup", amountUsd? }
 * Creates a Stripe Checkout Session and returns its URL. The subscription grant
 * happens on invoice.paid; top-up credits on checkout.session.completed.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { PLANS, PAID_PLAN_IDS, TOPUP_MIN_USD, TOPUP_MAX_USD, creditsForTopupUsd } from "@/lib/billing/creditConfig";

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
  // with the single-plan client). Only paid plans are checkout-able.
  const { type, amountUsd, plan = "pro" } = await request.json();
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
    const priceId = PLANS[plan].stripePriceId;
    if (!priceId) {
      return NextResponse.json({ error: "Subscription price not configured." }, { status: 503 });
    }
    session = await stripe.checkout.sessions.create({
      ...common,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      // Stamp the plan on the subscription so the webhook can resolve it even before
      // the price→plan map is consulted (belt-and-suspenders with planForStripePrice).
      subscription_data: { metadata: { userId: user.id, plan } },
      metadata: { userId: user.id, type: "subscription", plan },
    });
  } else if (type === "topup") {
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
