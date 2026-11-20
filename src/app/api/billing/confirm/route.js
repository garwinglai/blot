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
import { creditsForTopupUsd } from "@/lib/billing/creditConfig";
import { resolveInvoicePlan, invoiceCreditCycle } from "@/lib/billing/invoicePlan";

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
    // Credits from DOLLARS PAID, not session metadata, same as the webhook.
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

      // The same plan, interval and credit cycle the webhook writes (invoicePlan.js), so a
      // semi-annual buyer gets a monthly cycle whichever of the two lands first.
      const line = inv.lines?.data?.[0];
      const { data: current } = await admin.from("user_credits").select("plan").eq("user_id", user.id).maybeSingle();
      const resolved = await resolveInvoicePlan(stripe, inv, { currentPlan: current?.plan });
      const plan = session.metadata?.plan || resolved.plan;
      const cycle = invoiceCreditCycle(line, resolved.interval);
      await recordSubscriptionInvoice({
        userId: user.id,
        invoiceId: inv.id,
        amountUsd: (inv.amount_paid || 0) / 100,
        plan,
        billingReason: inv.billing_reason || "subscription_create",
        periodStart: cycle.start.toISOString(),
        periodEnd: cycle.end ? cycle.end.toISOString() : null,
      });
    }
  }

  return NextResponse.json({ ok: true });
}
