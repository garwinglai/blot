/**
 * POST /api/billing/preferences — update the user's billing preferences.
 *
 * Currently a single flag: auto_spend_purchased. When on, debit_credits spends
 * purchased (rollover) credits automatically once plan credits run out. When off,
 * a debit may only draw from the plan pool and fails once it's exhausted, holding
 * the purchased pool back. Enforcement lives in the debit_credits RPC.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";

export const runtime = "nodejs";

export async function POST(req) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  if (typeof body.autoSpendPurchased !== "boolean") {
    return NextResponse.json({ error: "autoSpendPurchased must be a boolean." }, { status: 400 });
  }

  // Admin client scoped to this user's row — the preference is theirs alone.
  const admin = createAdminClient();
  const { error } = await admin
    .from("user_credits")
    .update({ auto_spend_purchased: body.autoSpendPurchased, updated_at: new Date().toISOString() })
    .eq("user_id", user.id);

  if (error) {
    console.error("[billing] update preferences failed:", error.message);
    return NextResponse.json({ error: "Couldn't save your preference." }, { status: 500 });
  }

  return NextResponse.json({ autoSpendPurchased: body.autoSpendPurchased });
}
