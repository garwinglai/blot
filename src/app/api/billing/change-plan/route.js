/**
 * POST /api/billing/change-plan — move an EXISTING subscriber between paid plans.
 * Body: { targetPlan: "light" | "pro" }  or  { action: "cancel_downgrade" }
 *
 *   UPGRADE (Light→Pro): takes effect now. Stripe charges the prorated difference
 *     immediately (always_invoice + error_if_incomplete, so a failed card aborts
 *     with no changes), then we grant the FULL credit delta (+20,000) into the
 *     expiring subscription pool for the rest of this period. No Pro signup bonus.
 *   DOWNGRADE (Pro→Light): scheduled at period end via a Stripe subscription
 *     schedule. The user keeps their current plan + credits until then; the next
 *     renewal invoice grants the new (lower) plan. Recorded as pending_plan.
 *   cancel_downgrade: release the schedule, clearing the pending change.
 *
 * Free / no-subscription users cannot change here — they must buy via Checkout.
 * Credits are granted here (upgrade) or by the webhook (renewal), never twice: the
 * delta grant is idempotent on the proration invoice id.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { PLANS, PAID_PLAN_IDS, planRank } from "@/lib/billing/creditConfig";
import { applyUpgradeCreditDelta } from "@/lib/billing/credits";

export const runtime = "nodejs";

const iso = (unixSeconds) => (unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null);

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return NextResponse.json({ error: "Billing is not configured yet." }, { status: 503 });
  }

  const { targetPlan, action } = await request.json();
  const admin = createAdminClient();

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status, stripe_subscription_id, period_end, pending_plan")
    .eq("user_id", user.id)
    .maybeSingle();

  const currentPlan = uc?.plan || "free";
  const subId = uc?.stripe_subscription_id;
  const activeSub = subId && ["active", "canceling", "past_due"].includes(uc?.subscription_status);

  // Cancel a pending downgrade — release the schedule, keep the current plan.
  if (action === "cancel_downgrade") {
    if (!uc?.pending_plan) return NextResponse.json({ error: "no_pending_change" }, { status: 400 });
    try {
      const sub = await stripe.subscriptions.retrieve(subId);
      if (sub.schedule) await stripe.subscriptionSchedules.release(sub.schedule);
    } catch (e) {
      console.error("[change-plan] release schedule failed:", e?.message);
      return NextResponse.json({ error: "stripe" }, { status: 502 });
    }
    await admin.from("user_credits").update({ pending_plan: null, updated_at: new Date().toISOString() }).eq("user_id", user.id);
    return NextResponse.json({ ok: true, plan: currentPlan, pendingPlan: null });
  }

  if (!PAID_PLAN_IDS.includes(targetPlan)) {
    return NextResponse.json({ error: "invalid_plan" }, { status: 400 });
  }
  // Free / lapsed users buy a fresh subscription via Checkout, not here.
  if (!activeSub) {
    return NextResponse.json({ error: "no_active_subscription", useCheckout: true }, { status: 409 });
  }
  if (targetPlan === currentPlan && !uc?.pending_plan) {
    return NextResponse.json({ error: "already_on_plan" }, { status: 400 });
  }

  const newPrice = PLANS[targetPlan].stripePriceId;
  if (!newPrice) return NextResponse.json({ error: "price_not_configured" }, { status: 503 });

  const direction = planRank(targetPlan) - planRank(currentPlan);

  try {
    const sub = await stripe.subscriptions.retrieve(subId);
    const itemId = sub.items.data[0].id;

    if (direction > 0) {
      // ── UPGRADE — immediate, prorated charge, then grant the full delta ──
      // Release any pending downgrade schedule first so it's a plain subscription.
      if (sub.schedule) await stripe.subscriptionSchedules.release(sub.schedule);
      const updated = await stripe.subscriptions.update(subId, {
        items: [{ id: itemId, price: newPrice }],
        proration_behavior: "always_invoice",
        payment_behavior: "error_if_incomplete",
        // Upgrading implies staying — clear any pending cancel so it doesn't lapse.
        cancel_at_period_end: false,
        metadata: { ...sub.metadata, userId: user.id, plan: targetPlan },
      });
      const invoiceId =
        typeof updated.latest_invoice === "string" ? updated.latest_invoice : updated.latest_invoice?.id;
      const creditsAdded = await applyUpgradeCreditDelta({
        userId: user.id, fromPlan: currentPlan, toPlan: targetPlan, invoiceId,
      });
      await admin.from("user_credits").update({
        plan: targetPlan,
        monthly_grant: PLANS[targetPlan].monthlyGrant,
        pending_plan: null,
        subscription_status: "active",
        // 2025+ API keeps current_period_end on the item; fall back for older versions.
        period_end:
          iso(updated.items?.data?.[0]?.current_period_end ?? updated.current_period_end) ||
          uc?.period_end,
        updated_at: new Date().toISOString(),
      }).eq("user_id", user.id);
      return NextResponse.json({ ok: true, plan: targetPlan, creditsAdded });
    }

    // ── DOWNGRADE — schedule the switch at period end; keep everything until then ──
    let scheduleId = sub.schedule;
    if (!scheduleId) {
      const created = await stripe.subscriptionSchedules.create({ from_subscription: subId });
      scheduleId = created.id;
    }
    const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
    const current = schedule.phases[schedule.phases.length - 1]; // the live phase
    await stripe.subscriptionSchedules.update(scheduleId, {
      end_behavior: "release",
      phases: [
        {
          items: current.items.map((i) => ({ price: i.price, quantity: i.quantity || 1 })),
          start_date: current.start_date,
          end_date: current.end_date,
        },
        { items: [{ price: newPrice, quantity: 1 }] },
      ],
    });
    // The phase's end_date is the real switch moment (live from Stripe). Persist it
    // so the stored period_end self-heals if a renewal webhook was ever missed.
    const switchAt = iso(current.end_date) || uc?.period_end;
    await admin
      .from("user_credits")
      .update({ pending_plan: targetPlan, period_end: switchAt, updated_at: new Date().toISOString() })
      .eq("user_id", user.id);
    return NextResponse.json({ ok: true, plan: currentPlan, pendingPlan: targetPlan, effectiveAt: switchAt });
  } catch (e) {
    console.error("[change-plan] stripe failed:", e?.message);
    // A declined proration charge surfaces here — surface a clean error, no changes.
    return NextResponse.json({ error: "stripe", message: e?.message }, { status: 502 });
  }
}
