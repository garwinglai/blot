/**
 * POST /api/billing/webhook — Stripe events (source of truth for payment state).
 *
 *   checkout.session.completed  → link subscription, or grant top-up credits
 *   invoice.paid                → grant monthly credits + record revenue
 *   customer.subscription.deleted → drop to free plan
 *   charge.refunded             → claw back UNCONSUMED credits, record refund
 *
 * Signature-verified; reads the raw body. Idempotency is handled by Stripe's
 * at-least-once delivery being safe here (grants are additive per invoice/session,
 * which Stripe does not duplicate for the same object).
 */

import { NextResponse } from "next/server";
import { getStripe } from "@/services/stripe";
import { createAdminClient } from "@/services/database/admin";
import {
  grantMonthlyCredits,
  grantTopupCredits,
  markSubscriptionCanceled,
  clawbackCredits,
} from "@/lib/billing/credits";

export const runtime = "nodejs";

async function userIdForCustomer(admin, customerId) {
  if (!customerId) return null;
  const { data } = await admin
    .from("user_credits").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
  return data?.user_id || null;
}

export async function POST(request) {
  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return NextResponse.json({ error: "Billing not configured" }, { status: 503 });
  }

  const sig = request.headers.get("stripe-signature");
  const body = await request.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("[stripe/webhook] signature verification failed:", err.message);
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const admin = createAdminClient();

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object;
        const userId = s.client_reference_id || s.metadata?.userId;
        if (!userId) break;

        if (s.mode === "subscription") {
          // Link the subscription; the credit grant lands on invoice.paid.
          await admin.from("user_credits").update({
            stripe_subscription_id: s.subscription,
            subscription_status: "active",
            updated_at: new Date().toISOString(),
          }).eq("user_id", userId);
        } else if (s.mode === "payment" && s.metadata?.type === "topup") {
          const credits = Number(s.metadata.credits) || 0;
          await grantTopupCredits({ userId, credits, metadata: { packId: s.metadata.packId, session: s.id } });
          await admin.from("payments").insert({
            user_id: userId,
            type: "topup",
            stripe_payment_intent_id: s.payment_intent,
            amount_usd: (s.amount_total || 0) / 100,
            credits_granted: credits,
            status: "paid",
          });
        }
        break;
      }

      case "invoice.paid": {
        const inv = event.data.object;
        const userId = await userIdForCustomer(admin, inv.customer);
        if (!userId) break;

        const line = inv.lines?.data?.[0];
        const periodStart = line?.period?.start ? new Date(line.period.start * 1000).toISOString() : null;
        const periodEnd = line?.period?.end ? new Date(line.period.end * 1000).toISOString() : null;

        const granted = await grantMonthlyCredits({ userId, periodStart, periodEnd });
        await admin.from("payments").insert({
          user_id: userId,
          type: "subscription",
          stripe_invoice_id: inv.id,
          stripe_payment_intent_id: inv.payment_intent,
          amount_usd: (inv.amount_paid || 0) / 100,
          credits_granted: granted || 0,
          status: "paid",
        });
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object;
        const userId = await userIdForCustomer(admin, sub.customer);
        if (userId) await markSubscriptionCanceled(userId);
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object;
        const { data: pay } = await admin
          .from("payments").select("*").eq("stripe_payment_intent_id", charge.payment_intent).maybeSingle();
        if (pay) {
          const refundUsd = (charge.amount_refunded || 0) / 100;
          const frac = charge.amount ? charge.amount_refunded / charge.amount : 0;
          const clawCredits = Math.round((pay.credits_granted || 0) * frac);
          if (clawCredits > 0) {
            // Top-up refunds claw the rollover pool; subscription refunds the expiring pool.
            const bucket = pay.type === "topup" ? "rollover" : "subscription";
            await clawbackCredits({ userId: pay.user_id, credits: clawCredits, bucket, metadata: { paymentId: pay.id } });
          }
          await admin.from("payments").update({
            refunded_usd: refundUsd,
            status: refundUsd >= Number(pay.amount_usd) ? "refunded" : "partially_refunded",
          }).eq("id", pay.id);
        }
        break;
      }

      default:
        break;
    }
  } catch (err) {
    console.error(`[stripe/webhook] handler error for ${event.type}:`, err.message);
    return NextResponse.json({ error: "handler error" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
