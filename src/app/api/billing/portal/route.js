/**
 * POST /api/billing/portal — open the Stripe customer portal (manage / cancel
 * subscription, update card). Returns the portal URL.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";

export const runtime = "nodejs";

// Cached across warm invocations so we don't list/create a config every open.
let cachedPortalConfigId = null;

/**
 * A portal configuration with PLAN SWITCHING DISABLED — upgrades/downgrades must
 * go through our /api/billing/change-plan flow so the credit-delta and scheduled-
 * downgrade logic always runs. Cancel, card update, and invoices stay on. Reused
 * by tag (metadata.blot) so repeated opens don't clutter the Stripe account.
 */
async function getLockedPortalConfig(stripe, appUrl) {
  if (cachedPortalConfigId) return cachedPortalConfigId;
  const list = await stripe.billingPortal.configurations.list({ limit: 100 });
  const existing = list.data.find((c) => c.active && c.metadata?.blot === "locked_plan_switch");
  if (existing) {
    cachedPortalConfigId = existing.id;
    return existing.id;
  }
  const created = await stripe.billingPortal.configurations.create({
    business_profile: { headline: "Manage your Blot subscription" },
    metadata: { blot: "locked_plan_switch" },
    default_return_url: `${appUrl}/settings?tab=billing`,
    features: {
      subscription_update: { enabled: false },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      payment_method_update: { enabled: true },
      invoice_history: { enabled: true },
    },
  });
  cachedPortalConfigId = created.id;
  return created.id;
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

  const admin = createAdminClient();
  const { data: uc } = await admin
    .from("user_credits").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  if (!uc?.stripe_customer_id) {
    return NextResponse.json({ error: "No billing account yet." }, { status: 400 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const configuration = await getLockedPortalConfig(stripe, appUrl);
  const session = await stripe.billingPortal.sessions.create({
    customer: uc.stripe_customer_id,
    configuration,
    return_url: `${appUrl}/settings?tab=billing`,
  });

  return NextResponse.json({ url: session.url });
}
