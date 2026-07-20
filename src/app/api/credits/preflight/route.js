/**
 * GET /api/credits/preflight — a fast "can this user afford one action?" gate.
 *
 * Returns the SAME decision the chat stream and every LLM/gen endpoint enforce
 * server-side (getCredits().spendable), plus the fields the out-of-credits modal
 * needs. Its job is to let the client gate an action BEFORE it fires an LLM/Fal
 * turn — so the user sees "add credits" instantly and we never waste the call,
 * and so an action that carries staged work (an edit ledger, a regen) doesn't
 * clear that work only to hit a 402.
 *
 * This is an optimization, not the source of truth — the server-side gate on
 * each endpoint still runs. So the client fails OPEN if this call errors.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getCredits } from "@/lib/billing/credits";
import { TOPUP_PER_CREDIT_USD } from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const credits = await getCredits(user.id, supabase);
  const spendable = credits.spendable ?? 0;
  // Held back = they HAVE purchased credits but auto-spend is off, so the turn
  // can't draw from them. Mirrors the chat stream's out_of_credits contract
  // exactly so the modal reads the same on either path.
  const heldBack = (credits.purchasedLeft ?? 0) > 0;

  return NextResponse.json({
    ok: spendable > 0,
    spendable,
    plan: credits.plan || "free",
    heldBack,
    purchasedDollars: (credits.purchasedLeft ?? 0) * TOPUP_PER_CREDIT_USD,
  });
}
