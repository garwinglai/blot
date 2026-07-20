/**
 * POST /api/billing/confirm  Body: { sessionId }
 *
 * Called by the inline checkout's onComplete so credits land the instant payment
 * succeeds, without waiting on (or depending on) the webhook. Retrieves the
 * Checkout Session, verifies it's paid and belongs to this user, then grants
 * credits via the same idempotent helpers the webhook uses — so the two can both
 * run and credits are granted exactly once.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { recordTopupPayment, recordSubscriptionInvoice } from "@/lib/billing/credits";
import { planForStripePrice, creditsForTopupUsd } from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

const idOf = (v) => (typeof v === "string" ? v : v?.id);

export async function POST(request) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return NextResponse.json({ error: "Billing not configured" }, { status: 503 });
  }

  const { sessionId } = await request.json();
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId required" }, { status: 400 });
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["subscription.latest_invoice"],
  });

  // Security: the session must belong to the authenticated user.
  if (session.client_reference_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (session.mode === "payment" && session.payment_status === "paid" && session.metadata?.type === "topup") {
    // Credits from DOLLARS PAID, not session metadata — see the webhook for why
    // (pre-rescale sessions carry the old credit unit; dollars don't).
    const topupUsd = (session.amount_total || 0) / 100;
    await recordTopupPayment({
      userId: user.id,
      paymentIntentId: idOf(session.payment_intent),
      amountUsd: topupUsd,
      credits: topupUsd > 0
        ? creditsForTopupUsd(topupUsd)
        : Number(session.metadata.credits) || 0,
      metadata: { session: session.id, via: "confirm" },
    });
  } else if (session.mode === "subscription" && session.subscription) {
    const sub = session.subscription;
    const inv = sub.latest_invoice;
    if (inv && inv.status === "paid") {
      const admin = createAdminClient();
      await admin
        .from("user_credits")
        .update({ stripe_subscription_id: idOf(sub), subscription_status: "active", updated_at: new Date().toISOString() })
        .eq("user_id", user.id);

      const line = inv.lines?.data?.[0];
      // Resolve which plan was bought so a Light checkout grants 10,000 (not the
      // Pro default). The session's stamped metadata is the primary source; the
      // invoice line's price is the fallback. billing_reason is subscription_create
      // for this first invoice, which is what unlocks the Pro signup bonus.
      const plan = session.metadata?.plan || planForStripePrice(line?.price?.id) || "pro";
      await recordSubscriptionInvoice({
        userId: user.id,
        invoiceId: inv.id,
        amountUsd: (inv.amount_paid || 0) / 100,
        plan,
        billingReason: inv.billing_reason || "subscription_create",
        periodStart: line?.period?.start ? new Date(line.period.start * 1000).toISOString() : null,
        periodEnd: line?.period?.end ? new Date(line.period.end * 1000).toISOString() : null,
      });
    }
  }

  return NextResponse.json({ ok: true });
}
