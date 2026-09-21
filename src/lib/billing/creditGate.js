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
import { settleCreditCycle } from "./creditCycle";
import { TOPUP_PER_CREDIT_USD } from "./creditConfig";
import { getTrialRecord } from "./trialStore";
import { trialState, neverSubscribed } from "./trial";

/**
 * Money-spending routes that are DELIBERATELY NOT GATED, and why.
 *
 * An import graph over src/app/api finds 27 routes that reach a paid provider.
 * Twenty run `spendGate`. These seven do not, and each one is a decision rather
 * than an oversight — so a future sweep that "finds ungated spend" can check this
 * list before adding a gate that breaks something.
 *
 *   cron/resume-creative-builds  No user session. Finishes work already paid for;
 *                                gating would strand a half-built campaign whose
 *                                credits were debited when it started.
 *                                (cron/collect-video-jobs was the same case and was
 *                                removed in the 2026-09 cleanup — video generation is
 *                                off behind VIDEO_ADS_ENABLED, so no job can exist.
 *                                It comes back with the feature, ungated, same reason.)
 *
 *   onboarding/analyze           PRE-SIGNUP. These run at /start for a visitor with
 *   onboarding/identify          no account, so there is no trial to be over and
 *                                nobody to bill. Bounded by the per-IP lead limit
 *                                (3/hour, 10/day) and the ONBOARDING_ANALYSES
 *                                counter — see UNMETERED_BY_DESIGN in
 *                                meterCoverage.test.js.
 *
 *   onboarding/claim             Runs immediately after signup to attach the
 *                                pre-signup work to the new account. The trial is
 *                                hours old at that point, so a gate could only ever
 *                                fire on a bug, and firing would strand the lead.
 *
 *   tools/run                    Public lead magnet, no account. Capped by email
 *                                verification + DAILY_RUN_CEILING + per-IP limit.
 *
 *   contact                      Public form.
 *
 *   challenge/progress           VERIFIED SHORT-CIRCUIT, not an omission.
 *                                computeChallengeProgress returns NOT_ENROLLED on
 *                                `!stripeSubscriptionId && !forced`, so a trial user
 *                                never reaches the paid web search. Gating it would
 *                                add a trial_grants read to a route that runs on
 *                                every tracker load, protecting nothing.
 *
 * ⚠️ THE PAUSE BUTTON IS NOT ON THIS LIST BECAUSE IT NEVER NEEDED TO BE.
 * campaign-actions/execute spends nothing, so it is open by construction — and it
 * must stay that way. If a trial lapses while a campaign is live on Meta, the
 * owner's ad budget keeps spending; blocking pause or kill would be holding their
 * money hostage. Never add a gate there.
 */

/**
 * The ONE gate every money-spending route runs. Trial first, then credits.
 *
 * ⚠️ USE THIS, NOT outOfCreditsResponse, ON ANY NEW SPEND ROUTE. Two separate
 * calls at a call site is two chances to add one and forget the other, and the
 * one people forget is whichever shipped second. Composing them here means a
 * route cannot be half-gated.
 *
 * ⚠️ ORDER IS DELIBERATE: TRIAL BEFORE CREDITS. An expired trial user may still
 * have credits sitting in their balance — the clock runs out first for most
 * people, and the grant is a ceiling, not a schedule. Checking credits first
 * would wave them straight through with a perfectly healthy balance.
 *
 * Takes the whole `user` (not a userId) because the trial clock needs the email
 * and created_at that `getAuthUser` has already loaded — passing the id alone
 * would mean a second round-trip to auth for something we are holding.
 *
 * Returns a 402 Response, or null when the action may proceed.
 */
export async function spendGate(user, supabase) {
  // Credit maintenance runs FIRST, and must: a semi-annual subscriber whose cycle
  // rolled over while they were away would otherwise be told they are out of credits
  // in the very request that was about to grant them. Cheap-gated to one indexed
  // read for everyone who isn't due, and it never throws. See creditCycle.js —
  // this replaced the grant-credit-cycles and release-referrals crons.
  await settleCreditCycle(user?.id, supabase);

  const trial = await trialExpiredResponse(user, supabase);
  if (trial) return trial;
  return outOfCreditsResponse(user?.id, supabase);
}

/**
 * 402 when this account's 7 days are up and they never subscribed, else null.
 *
 * The response carries `daysLeft` and `endsAt` as well as the verdict so the
 * modal can say something true without a second request.
 *
 * ⚠️ FAILS OPEN ON ITS OWN ERRORS, LIKE EVERY OTHER GATE HERE. getTrialRecord
 * swallows read failures and hands back the account's created_at; trialEndsAt
 * returns null for anything unparseable and isTrialExpired reads null as NOT
 * expired. A database blip must never paywall someone.
 */
export async function trialExpiredResponse(user, supabase) {
  if (!user?.id) return null;

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status")
    .eq("user_id", user.id)
    .maybeSingle();

  // Cheap short-circuit: a subscriber (or ex-subscriber) is outside the trial
  // system entirely, so skip the trial_grants read for everyone who has ever
  // paid us. `neverSubscribed` is the same allowlist isTrialExpired applies, so
  // this can only skip work, never change a verdict.
  const account = { plan: uc?.plan, subscriptionStatus: uc?.subscription_status };
  if (!neverSubscribed(account)) return null;

  const { startedAt, extraDays } = await getTrialRecord({
    email: user.email,
    accountCreatedAt: user.created_at,
  });
  const state = trialState({ ...account, startedAt, extraDays });
  if (!state.expired) return null;

  return NextResponse.json(
    {
      error: "trial_over",
      message: "Your free trial has ended. Choose a plan to keep going.",
      plan: uc?.plan || "free",
      endsAt: state.endsAt,
      daysLeft: 0,
    },
    { status: 402 },
  );
}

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
 * True when a FREE user already has a campaign live on Meta (their one free
 * launch). Subscribers: always false. Count = campaigns with a meta_campaign_id
 * (successful pushes). No re-push exemption is needed here: the push route
 * rejects re-pushing an already-`pushed` plan before this gate runs, so any push
 * that reaches it is a NEW campaign attempt. Shared by the server push gate and
 * the client pre-check endpoint so they can never disagree.
 */
export async function isFreeCampaignPushBlocked(userId, supabase) {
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
export async function freeCampaignPushBlocked(userId, supabase) {
  return (await isFreeCampaignPushBlocked(userId, supabase)) ? freeLimitResponse("campaign") : null;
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
