/**
 * POST /api/billing/portal — open the Stripe customer portal (manage / cancel
 * subscription, update card). Returns the portal URL.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";

export const runtime = "nodejs";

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

  const admin = createAdminClient();
  const { data: uc } = await admin
    .from("user_credits").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  if (!uc?.stripe_customer_id) {
    return NextResponse.json({ error: "No billing account yet." }, { status: 400 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const session = await stripe.billingPortal.sessions.create({
    customer: uc.stripe_customer_id,
    return_url: `${appUrl}/settings?tab=billing`,
  });

  return NextResponse.json({ url: session.url });
}
