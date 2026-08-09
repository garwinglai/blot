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
import {
  planForStripePrice,
  intervalForStripePrice,
  billingIntervalFromPrice,
  planById,
  creditsForTopupUsd,
  nextCreditCycleEnd,
} from "@/lib/billing/creditConfig";
import { sendRefundClearedEmail } from "@/services/email";

export const runtime = "nodejs";

async function userIdForCustomer(admin, customerId) {
  if (!customerId) return null;
  const { data } = await admin
    .from("user_credits").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
  return data?.user_id || null;
}

/**
 * Which plan AND billing interval an invoice is for. A create/renewal invoice has
 * one plan line; a proration invoice (upgrade) carries both the old (credit) and
 * new (charge) price lines, so we fall back to the subscription's CURRENT price,
 * then its metadata. (Only create/cycle actually grant credits, so the value only
 * has to be right there — but this stays correct for all reasons.)
 *
 * The interval matters because it decides how far out the CREDIT cycle runs: a
 * semi-annual invoice's line period is 6 months, and storing that as the credit
 * period would hand the user one grant to cover half a year.
 */
/**
 * PLAN and INTERVAL are resolved INDEPENDENTLY, each down its own fallback
 * chain. They used to be coupled — the first branch that recognised the plan
 * also fixed the interval — which is how a semi-annual Light subscription got
 * booked as monthly: the plan was recognised, the interval lookup beside it
 * returned null, `|| "monthly"` swallowed it, and the branch returned before
 * the metadata fallback that held the right answer could ever run.
 *
 * Interval order: Stripe's own recurring data (authoritative, config-free),
 * then our price-id map, then the metadata checkout stamped on the
 * subscription. Only if all three are silent do we assume monthly.
 */
function resolvePlanAndInterval(price, metadata) {
  return {
    plan: planForStripePrice(price?.id) || metadata?.plan || null,
    interval:
      billingIntervalFromPrice(price)
      || intervalForStripePrice(price?.id)
      || metadata?.interval
      || "monthly",
  };
}

export async function resolveInvoicePlan(stripe, inv) {
  const subId = typeof inv.subscription === "string" ? inv.subscription : inv.subscription?.id;
  if (subId) {
    try {
      const sub = await stripe.subscriptions.retrieve(subId);
      const { plan, interval } = resolvePlanAndInterval(sub.items?.data?.[0]?.price, sub.metadata);
      if (plan) return { plan, interval };
    } catch { /* fall through to the line scan */ }
  }
  for (const line of inv.lines?.data || []) {
    // Newer Stripe API versions moved the price off the line item and into
    // `pricing.price_details`, so read both rather than silently seeing nothing.
    const price = line.price || (line.pricing?.price_details?.price
      ? { id: line.pricing.price_details.price }
      : null);
    const { plan, interval } = resolvePlanAndInterval(price, null);
    if (plan) return { plan, interval };
  }
  return { plan: "pro", interval: "monthly" };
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
          // Credits from DOLLARS PAID, not session metadata. The metadata was
          // stamped at checkout time, so a session created before the
          // CREDITS_PER_USD 100->1000 deploy carries the old unit — honoring it
          // would grant 1/10th the value the customer paid for. The dollar
          // amount is scale-invariant, so recomputing is always correct.
          const amountUsd = (s.amount_total || 0) / 100;
          await recordTopupPayment({
            userId,
            paymentIntentId: s.payment_intent,
            amountUsd,
            credits: amountUsd > 0
              ? creditsForTopupUsd(amountUsd)
              : Number(s.metadata.credits) || 0,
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
        const { plan, interval } = await resolveInvoicePlan(stripe, inv);

        // The CREDIT cycle, which is always ~1 month — not the invoice's line
        // period. For a monthly subscriber the two are the same; for a semi-annual
        // one the line period spans 6 months, and the remaining five cycles are
        // granted by the grant-credit-cycles cron. Storing the 6-month end here
        // would both skip those grants and tell the user their credits "reset" in
        // half a year.
        const cycleStart = line?.period?.start ? new Date(line.period.start * 1000) : new Date();
        const cycleEnd =
          interval === "semiannual"
            ? nextCreditCycleEnd(cycleStart)
            : line?.period?.end
              ? new Date(line.period.end * 1000)
              : nextCreditCycleEnd(cycleStart);

        await recordSubscriptionInvoice({
          userId,
          invoiceId: inv.id,
          amountUsd: (inv.amount_paid || 0) / 100,
          plan,
          billingReason: inv.billing_reason,
          periodStart: cycleStart.toISOString(),
          periodEnd: cycleEnd ? cycleEnd.toISOString() : null,
        });
        break;
      }

      case "customer.subscription.updated": {
        // Keep the plan label + status in sync when a subscription's price changes
        // (upgrade takes effect immediately; a scheduled downgrade's price flips at
        // period end). Credits are NEVER granted here — only invoice.paid grants —
        // and pending_plan is left untouched so a scheduled downgrade banner stays.
        const sub = event.data.object;
        const userId = await userIdForCustomer(admin, sub.customer);
        if (!userId) break;
        const { plan: planId, interval } = resolvePlanAndInterval(
          sub.items?.data?.[0]?.price,
          sub.metadata,
        );
        const status = sub.cancel_at_period_end
          ? "canceling"
          : sub.status === "active" || sub.status === "trialing"
            ? "active"
            : sub.status;
        const update = { subscription_status: status, updated_at: new Date().toISOString() };
        if (planId) {
          update.plan = planId;
          update.monthly_grant = planById(planId).monthlyGrant;
        }
        // 2025+ API keeps current_period_end on the item; fall back for older versions.
        const periodEnd = sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end;
        // MONTHLY ONLY. period_end is the credit cycle, and for a semi-annual
        // subscriber Stripe's current_period_end is the 6-month renewal — writing
        // it here would push the next credit grant out five months and stall the
        // cron (which only acts on a cycle that has actually come due). The Stripe
        // renewal date is read live by /api/billing/status instead.
        if (periodEnd && interval === "monthly") {
          update.period_end = new Date(periodEnd * 1000).toISOString();
        }
        await admin.from("user_credits").update(update).eq("user_id", userId);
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
        // Matching a refunded charge to our payment row:
        //  1. By the real PaymentIntent — stored on every row (stripe_pi_id), and
        //     also the dedup key for top-ups (stripe_payment_intent_id). This is
        //     the deterministic match for both payment types.
        //  2. Legacy/edge: the charge carries the invoice id directly.
        //  3. Last-ditch for legacy rows with no stored PI: customer + amount.
        let pay = null;
        const pi = charge.payment_intent;
        if (pi) {
          ({ data: pay } = await admin
            .from("payments").select("*")
            .or(`stripe_payment_intent_id.eq.${pi},stripe_pi_id.eq.${pi}`)
            .maybeSingle());
        }
        if (!pay && charge.invoice) {
          ({ data: pay } = await admin
            .from("payments").select("*").eq("stripe_invoice_id", charge.invoice).maybeSingle());
        }
        if (!pay && charge.customer) {
          const { data: u } = await admin
            .from("user_credits").select("user_id").eq("stripe_customer_id", charge.customer).maybeSingle();
          if (u?.user_id) {
            const { data: cands } = await admin
              .from("payments").select("*")
              .eq("user_id", u.user_id).eq("type", "subscription").neq("status", "refunded")
              .order("created_at", { ascending: false });
            pay = (cands || []).find((p) => Math.round(Number(p.amount_usd) * 100) === (charge.amount || 0)) || null;
            if (pay) console.warn(`[stripe/webhook] charge.refunded matched by customer+amount → payment ${pay.id}`);
          }
        }
        if (pay) {
          const refundUsd = (charge.amount_refunded || 0) / 100;
          const fullyRefunded = refundUsd >= Number(pay.amount_usd);
          await admin.from("payments").update({
            refunded_usd: refundUsd,
            status: fullyRefunded ? "refunded" : "partially_refunded",
          }).eq("id", pay.id);

          if (pay.type === "subscription" && fullyRefunded) {
            // A fully refunded subscription means the user no longer has Pro. End it
            // now (not at period end) and drop to free, forfeiting plan credits.
            // Purchased credits are untouched. markSubscriptionCanceled nulls the
            // sub id, so cancel in Stripe first.
            const { data: uc } = await admin
              .from("user_credits").select("stripe_subscription_id").eq("user_id", pay.user_id).maybeSingle();
            if (uc?.stripe_subscription_id) {
              try { await getStripe().subscriptions.cancel(uc.stripe_subscription_id); }
              catch (e) { console.error("[stripe/webhook] cancel-on-refund failed:", e.message); }
            }
            await markSubscriptionCanceled(pay.user_id);
            // Tell the user their refund cleared and Pro ended (best-effort).
            try {
              const { data: au } = await admin.auth.admin.getUserById(pay.user_id);
              if (au?.user?.email) await sendRefundClearedEmail({ email: au.user.email });
            } catch (e) {
              console.error("[stripe/webhook] refund-cleared email failed:", e?.message);
            }
          } else {
            // Top-ups (and partial subscription refunds) claw back proportionally.
            // amount_refunded is CUMULATIVE, and we subtract what's already clawed
            // so partials and Stripe redeliveries never double-claw.
            const frac = charge.amount ? charge.amount_refunded / charge.amount : 0;
            const targetClaw = Math.round((pay.credits_granted || 0) * frac);
            const { data: priorRefunds } = await admin
              .from("credit_ledger")
              .select("delta")
              .eq("user_id", pay.user_id)
              .eq("reason", "refund")
              .filter("metadata->>paymentId", "eq", pay.id);
            const alreadyClawed = (priorRefunds || []).reduce((s, r) => s + Math.max(0, -(r.delta || 0)), 0);
            const toClaw = Math.max(0, targetClaw - alreadyClawed);
            if (toClaw > 0) {
              const bucket = pay.type === "topup" ? "rollover" : "subscription";
              await clawbackCredits({ userId: pay.user_id, credits: toClaw, bucket, metadata: { paymentId: pay.id } });
            }
          }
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
