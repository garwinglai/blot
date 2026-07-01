/**
 * GET /api/billing/invoice/[id] — redirect to the Stripe invoice PDF (for a Pro
 * subscription payment) or the charge receipt (for a credit top-up). [id] is the
 * payments row id. Only the owner can fetch it.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";

export const runtime = "nodejs";

export async function GET(request, { params }) {
  const { id } = await params;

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

  const admin = createAdminClient();
  const { data: pay } = await admin
    .from("payments")
    .select("type, stripe_invoice_id, stripe_payment_intent_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!pay) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let url = null;
  try {
    if (pay.type === "subscription" && pay.stripe_invoice_id?.startsWith("in_")) {
      const inv = await stripe.invoices.retrieve(pay.stripe_invoice_id);
      url = inv.invoice_pdf || inv.hosted_invoice_url;
    } else if (pay.type === "topup" && pay.stripe_payment_intent_id?.startsWith("pi_")) {
      const pi = await stripe.paymentIntents.retrieve(pay.stripe_payment_intent_id, {
        expand: ["latest_charge"],
      });
      url = pi.latest_charge?.receipt_url;
    }
  } catch (err) {
    console.error("[billing/invoice] retrieve failed:", err.message);
  }

  if (!url) {
    return NextResponse.json({ error: "Invoice not available for this item." }, { status: 404 });
  }
  return NextResponse.redirect(url);
}
