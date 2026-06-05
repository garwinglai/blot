/**
 * POST /api/billing/checkout
 * Body: { type: "subscription" | "topup", packId? }
 * Creates a Stripe Checkout Session and returns its URL. The subscription grant
 * happens on invoice.paid; top-up credits on checkout.session.completed.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { PLANS, TOPUP_PACKS } from "@/lib/billing/creditConfig";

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

  const { type, packId } = await request.json();
  const admin = createAdminClient();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const success_url = `${appUrl}/settings?tab=billing&checkout=success`;
  const cancel_url = `${appUrl}/settings?tab=billing&checkout=cancel`;

  const customerId = await getOrCreateCustomer(stripe, admin, user.id, user.email);

  let session;
  if (type === "subscription") {
    if (!PLANS.pro.stripePriceId) {
      return NextResponse.json({ error: "Subscription price not configured." }, { status: 503 });
    }
    session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: PLANS.pro.stripePriceId, quantity: 1 }],
      client_reference_id: user.id,
      subscription_data: { metadata: { userId: user.id } },
      metadata: { userId: user.id, type: "subscription" },
      success_url,
      cancel_url,
    });
  } else if (type === "topup") {
    const pack = TOPUP_PACKS.find((p) => p.id === packId);
    if (!pack?.stripePriceId) {
      return NextResponse.json({ error: "Top-up pack not configured." }, { status: 503 });
    }
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{ price: pack.stripePriceId, quantity: 1 }],
      client_reference_id: user.id,
      metadata: { userId: user.id, type: "topup", packId: pack.id, credits: String(pack.credits) },
      payment_intent_data: { metadata: { userId: user.id, type: "topup", credits: String(pack.credits) } },
      success_url,
      cancel_url,
    });
  } else {
    return NextResponse.json({ error: "Invalid checkout type." }, { status: 400 });
  }

  return NextResponse.json({ url: session.url });
}
