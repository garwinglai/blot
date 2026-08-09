/**
 * GET /api/billing/history — unified billing history for the current user:
 * real payments (subscriptions, credit top-ups) plus promotional credit
 * grants (signup gift, referral reward, Pro bonus). Paid payments are
 * downloadable via /api/billing/invoice/[id]; grants have no invoice.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";

export const runtime = "nodejs";

// `grant_pro_bonus` is RETIRED — nothing issues it any more. The label stays
// because this is a read path over history: rows granted before the perk was
// removed still exist, and dropping the label would render them blank.
// The two referral reasons are the two SIDES of one payout and read from
// opposite ends: `grant_referral` is what you earned for sending the link,
// `grant_referral_friend` is what you were given for arriving on one.
// This map doubles as the WHITELIST of reasons this route reads, so a grant
// reason that isn't listed here is invisible to the user who received it.
const GRANT_LABELS = {
  grant_signup: "Signup gift",
  grant_referral: "Referral reward",
  grant_referral_friend: "Gift from a friend",
  grant_pro_bonus: "Pro bonus",
  // Comped by hand from the admin dashboard. Deliberately vague about who did
  // it and why — the internal note stays in the ledger, not on their invoice.
  grant_admin: "Credits from Blot",
};

export async function GET() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const [{ data: pays }, { data: grants }] = await Promise.all([
    admin
      .from("payments")
      .select("id, type, amount_usd, credits_granted, status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    admin
      .from("credit_ledger")
      .select("delta, reason, created_at")
      .eq("user_id", user.id)
      .in("reason", Object.keys(GRANT_LABELS))
      .order("created_at", { ascending: false }),
  ]);

  const items = [];
  for (const p of pays || []) {
    items.push({
      kind: "payment",
      id: p.id,
      label: p.type === "subscription" ? "Subscription" : "Credit top-up",
      amountUsd: Number(p.amount_usd) || 0,
      credits: p.credits_granted || 0,
      status: p.status,
      date: p.created_at,
      downloadable: p.status === "paid" || p.status === "partially_refunded",
    });
  }
  for (const g of grants || []) {
    items.push({
      kind: "grant",
      label: GRANT_LABELS[g.reason] || "Credit",
      credits: g.delta || 0,
      date: g.created_at,
      downloadable: false,
    });
  }
  items.sort((a, b) => new Date(b.date) - new Date(a.date));

  return NextResponse.json({ items });
}
