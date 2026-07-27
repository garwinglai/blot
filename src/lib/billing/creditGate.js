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

/** The user's plan id (free/light/pro). Defaults to free. */
export async function getUserPlan(userId, supabase) {
  const { data } = await supabase
    .from("user_credits").select("plan").eq("user_id", userId).maybeSingle();
  return data?.plan || "free";
}

const FREE_LIMIT_MESSAGE = {
  campaign: "You've launched your free campaign. Subscribe to launch more.",
  analysis: "You've run your free analysis. Subscribe to run more.",
};

/** 402 response the FreeLimitModal renders. `limit` is "campaign" | "analysis". */
function freeLimitResponse(limit) {
  return NextResponse.json(
    { error: "free_limit", limit, plan: "free", message: FREE_LIMIT_MESSAGE[limit] },
    { status: 402 },
  );
}

/**
 * True when a FREE user is over their 1-campaign limit for a NEW push. A
 * re-push/retry of the SAME campaign (the plan already created a Meta campaign)
 * never counts — pass `planHasMetaCampaign: true`. Subscribers: always false.
 * Count = campaigns with a meta_campaign_id (successful pushes). This is the
 * shared predicate used by BOTH the server push gate and the client pre-check
 * endpoint, so they can never disagree.
 */
export async function isFreeCampaignPushBlocked(userId, supabase, { planHasMetaCampaign } = {}) {
  if (planHasMetaCampaign) return false; // retry / edit-sync of the same campaign
  if ((await getUserPlan(userId, supabase)) !== "free") return false;
  const { count } = await supabase
    .from("campaigns").select("id", { count: "exact", head: true })
    .eq("user_id", userId).not("meta_campaign_id", "is", null);
  return (count ?? 0) >= 1;
}

/** True when a FREE user has already used their 1 analysis run. Subscribers: false. */
export async function isFreeAnalysisBlocked(userId, supabase) {
  if ((await getUserPlan(userId, supabase)) !== "free") return false;
  const { count } = await supabase
    .from("campaign_health_scores").select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return (count ?? 0) >= 1;
}

/** 402 free_limit(campaign) response, or null. Server push-gate wrapper. */
export async function freeCampaignPushBlocked(userId, supabase, opts) {
  return (await isFreeCampaignPushBlocked(userId, supabase, opts)) ? freeLimitResponse("campaign") : null;
}

/** 402 free_limit(analysis) response, or null. Server report-gate wrapper. */
export async function freeAnalysisBlocked(userId, supabase) {
  return (await isFreeAnalysisBlocked(userId, supabase)) ? freeLimitResponse("analysis") : null;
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
