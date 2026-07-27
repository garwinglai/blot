/**
 * Server-side credit enforcement for LLM/generation endpoints.
 *
 * The client pre-flight (preflightClient.js) is UX only — it fails open and a
 * caller can bypass it. THIS is the real lock: every endpoint that spends money
 * on an LLM/gen call must run `outOfCreditsResponse` at the top and return the
 * 402 before doing the work. Mirrors the chat stream's contract exactly so the
 * out-of-credits modal reads the same on any path.
 */

import { NextResponse } from "next/server";
import { getCredits } from "./credits";
import { TOPUP_PER_CREDIT_USD } from "./creditConfig";

/**
 * Returns a 402 Response when the user can't afford an action, else null.
 * Gate on SPENDABLE (honors the auto-spend rule), not raw balance — same as the
 * chat stream. `supabase` may be the user's RLS client or the admin client; both
 * resolve the user's own credits.
 */
export async function outOfCreditsResponse(userId, supabase) {
  const credits = await getCredits(userId, supabase);
  if ((credits.spendable ?? 0) > 0) return null;
  return NextResponse.json(
    {
      error: "out_of_credits",
      message: "You're out of credits.",
      plan: credits.plan || "free",
      heldBack: (credits.purchasedLeft ?? 0) > 0,
      purchasedDollars: (credits.purchasedLeft ?? 0) * TOPUP_PER_CREDIT_USD,
    },
    { status: 402 },
  );
}

/**
 * True once the user has finished onboarding. The website scrape/analysis during
 * onboarding is free; the SAME action later from the brand-kit panel is gated.
 * Reads the server-authoritative `user_profiles.onboarding_completed` flag, NOT a
 * client-sent flag — a request body could be spoofed to dodge the gate, this
 * can't. Fails safe: on any read error, treat as completed (gate applies).
 */
export async function hasCompletedOnboarding(userId, supabase) {
  const { data, error } = await supabase
    .from("user_profiles")
    .select("onboarding_completed")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return true; // fail safe — gate rather than give away free work
  return !!data?.onboarding_completed;
}
