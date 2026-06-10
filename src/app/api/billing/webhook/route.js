/**
 * POST /api/billing/webhook — Stripe events (source of truth for payment state).
 *
 *   checkout.session.completed  → link subscription, or grant top-up credits
 *   invoice.paid                → grant monthly credits + record revenue
 *   customer.subscription.deleted → drop to free plan
 *   charge.refunded             → claw back UNCONSUMED credits, record refund
 *
 * Signature-verified; reads the raw body. Idempotent at two layers: a claimed
 * event id (processed_stripe_events) skips redelivered events, and each handler
 * dedupes on its own object (payment PI/invoice id, ledger markers, clawback
 * accounting) so a released-and-retried event can't double-apply.
 */

import { NextResponse } from "next/server";
import { getStripe } from "@/services/stripe";
import { createAdminClient } from "@/services/database/admin";
import {
  recordTopupPayment,
  recordSubscriptionInvoice,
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

  // Idempotency: Stripe delivers at-least-once. Claim the event id first (the PK
  // makes the claim atomic); a duplicate delivery finds it already claimed and
  // skips. If the handler throws below, we release the claim so Stripe's retry
  // reprocesses it.
  const { data: claim } = await admin
    .from("processed_stripe_events")
    .upsert({ event_id: event.id, type: event.type }, { onConflict: "event_id", ignoreDuplicates: true })
    .select("event_id");
  if (!claim || claim.length === 0) {
    return NextResponse.json({ received: true, duplicate: true });
  }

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
          await recordTopupPayment({
            userId,
            paymentIntentId: s.payment_intent,
            amountUsd: (s.amount_total || 0) / 100,
            credits: Number(s.metadata.credits) || 0,
            metadata: { session: s.id },
          });
        }
        break;
      }

      case "invoice.paid": {
        const inv = event.data.object;
        const userId = await userIdForCustomer(admin, inv.customer);
        if (!userId) break;

        const line = inv.lines?.data?.[0];
        await recordSubscriptionInvoice({
          userId,
          invoiceId: inv.id,
          amountUsd: (inv.amount_paid || 0) / 100,
          periodStart: line?.period?.start ? new Date(line.period.start * 1000).toISOString() : null,
          periodEnd: line?.period?.end ? new Date(line.period.end * 1000).toISOString() : null,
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
        // Top-ups store the PaymentIntent (pi_…) in stripe_payment_intent_id;
        // subscription invoices store the invoice id (in_…) there. A charge only
        // carries the PI, so fall back to matching the invoice for subscriptions.
        let pay = null;
        if (charge.payment_intent) {
          ({ data: pay } = await admin
            .from("payments").select("*").eq("stripe_payment_intent_id", charge.payment_intent).maybeSingle());
        }
        if (!pay && charge.invoice) {
          ({ data: pay } = await admin
            .from("payments").select("*").eq("stripe_invoice_id", charge.invoice).maybeSingle());
        }
        if (pay) {
          const refundUsd = (charge.amount_refunded || 0) / 100;
          // amount_refunded is CUMULATIVE across partial refunds, so this is the
          // total credits that should be clawed for this payment so far.
          const frac = charge.amount ? charge.amount_refunded / charge.amount : 0;
          const targetClaw = Math.round((pay.credits_granted || 0) * frac);
          // Subtract what we've already clawed for this payment so repeat/partial
          // refunds (and Stripe redeliveries) never double-claw.
          const { data: priorRefunds } = await admin
            .from("credit_ledger")
            .select("delta")
            .eq("user_id", pay.user_id)
            .eq("reason", "refund")
            .filter("metadata->>paymentId", "eq", pay.id);
          const alreadyClawed = (priorRefunds || []).reduce((s, r) => s + Math.max(0, -(r.delta || 0)), 0);
          const toClaw = Math.max(0, targetClaw - alreadyClawed);
          if (toClaw > 0) {
            // Top-up refunds claw the rollover pool; subscription refunds the expiring pool.
            const bucket = pay.type === "topup" ? "rollover" : "subscription";
            await clawbackCredits({ userId: pay.user_id, credits: toClaw, bucket, metadata: { paymentId: pay.id } });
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
    // Release the idempotency claim so Stripe's retry reprocesses this event.
    await admin.from("processed_stripe_events").delete().eq("event_id", event.id);
    return NextResponse.json({ error: "handler error" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
