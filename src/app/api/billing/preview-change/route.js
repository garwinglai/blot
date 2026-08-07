/**
 * POST /api/billing/preview-change — what a plan/interval change would cost, and
 * what term it would buy. Read-only: it never touches the subscription.
 * Body: { targetPlan?, targetInterval? }
 *
 * Exists because "you'll be charged the prorated difference" is an acceptable
 * description of a $60 tier upgrade and a terrible one of a $596 switch to
 * bi-annual. The confirm modal quotes this number, so the user approves the
 * amount they'll actually be charged.
 *
 * Returns `{ immediate: false }` for changes that take effect at period end —
 * nothing is charged today, so there's nothing to quote.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getStripe } from "@/services/stripe";
import { LIVE_SUB_STATUSES } from "@/lib/billing/creditConfig";
import { resolvePlanChange, immediateChangeParams } from "@/lib/billing/planChange";

export const runtime = "nodejs";

const iso = (unix) => (unix ? new Date(unix * 1000).toISOString() : null);

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return NextResponse.json({ error: "Billing is not configured yet." }, { status: 503 });
  }

  const { targetPlan, targetInterval } = await request.json().catch(() => ({}));

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status, stripe_subscription_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const subId = uc?.stripe_subscription_id;
  if (!subId || !LIVE_SUB_STATUSES.includes(uc?.subscription_status)) {
    return NextResponse.json({ error: "no_active_subscription" }, { status: 409 });
  }

  try {
    const sub = await stripe.subscriptions.retrieve(subId);
    const change = resolvePlanChange({
      sub,
      currentPlan: uc.plan,
      targetPlan,
      targetInterval,
    });
    if (!change.priceId) {
      return NextResponse.json({ error: "price_not_configured" }, { status: 503 });
    }
    // Scheduled changes cost nothing today — the renewal invoice is the charge,
    // and it's just the plan's list price.
    if (!change.immediate) return NextResponse.json({ immediate: false });

    // Preview the SAME mutation change-plan would perform, so the quote can't
    // describe a different change than the one we'd make.
    const preview = await stripe.invoices.createPreview({
      customer: sub.customer,
      subscription: subId,
      subscription_details: immediateChangeParams(change),
    });

    // The last line is the new plan's own line; its period is the term being
    // bought. Prorated credits for unused time sit above it.
    const lines = preview.lines?.data || [];
    const term = lines[lines.length - 1]?.period;

    return NextResponse.json({
      immediate: true,
      amountDueUsd: (preview.amount_due || 0) / 100,
      termStart: iso(term?.start),
      termEnd: iso(term?.end),
      lines: lines.map((l) => ({
        description: l.description,
        amountUsd: (l.amount || 0) / 100,
      })),
    });
  } catch (e) {
    console.error("[preview-change] stripe failed:", e?.message);
    return NextResponse.json({ error: "stripe", message: e?.message }, { status: 502 });
  }
}
