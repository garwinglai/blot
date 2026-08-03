/**
 * Server-side credit metering — thin wrappers over the debit_credits /
 * grant_credits Postgres RPCs. Server-only (grants use the service role to
 * bypass RLS). Credit costs come from creditConfig.js (the pricing source).
 */

import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import {
  SIGNUP_GRANT,
  PLANS,
  planById,
  PRO_SIGNUP_BONUS,
  REFERRAL_REWARD,
  creditsForGeneration,
  costUsdForGeneration,
  creditsForLLM,
  costUsdForLLM,
} from "./creditConfig";
import { normalizeUsage } from "./usage";

/**
 * Build a `meter` object for a Fal generation from a tool's context. Returns
 * undefined when there's no user (e.g. background/creative-phase jobs) so those
 * paths run unmetered.
 */
export const meterFor = (context, action) =>
  context?.userId && context?.supabase
    ? {
        userId: context.userId,
        supabase: context.supabase,
        action,
        // The live turn's SSE emitter, when there is one. Running out of credits
        // MID-generation used to surface only as text the model narrated ("you're
        // out of credits") — the user got a sentence instead of the billing modal
        // every other out-of-credits path opens. Passing the emitter down lets the
        // generation layer raise the same signal. Undefined in background jobs,
        // and emitSSE itself no-ops on a closed stream, so this is safe either way.
        emitSSE: context.emitSSE,
      }
    : undefined;

/**
 * Build a `meter` for an LLM/token-billed call from a tool's context. Same shape
 * and no-user semantics as `meterFor` (background jobs run unmetered), but the
 * default action is "chat" and `action` labels the ledger row (e.g. "analysis",
 * "strategist", "creative", "brand", "classify") so COGS is attributable by
 * feature. Pass this as `meter` in a router call's options; the router debits the
 * ACTUAL winning model's usage after the call resolves.
 */
export const meterForLLM = (context, action = "chat") =>
  context?.userId && context?.supabase
    ? { userId: context.userId, supabase: context.supabase, action }
    : undefined;

/**
 * Normalize a Vercel AI SDK usage object (inputTokens/outputTokens/reasoningTokens,
 * or the older promptTokens/completionTokens) and post-paid debit it. Called by the
 * router after every metered LLM call. No-op without a meter or usage. `model` is a
 * model-registry key (LLM_PRICES key). Never throws (debitLLM swallows).
 */
export async function recordLLMUsage({ meter, model, usage }) {
  if (!meter?.userId || !usage) return;
  const u = normalizeUsage(usage);
  if (!(u.totalTokens > 0) && !(u.outputTokens > 0)) return;
  await debitLLM({
    userId: meter.userId,
    model,
    action: meter.action || "chat",
    tokens: u,
    metadata: { action: meter.action || "chat", ...(meter.metadata || {}) },
  });
}

/**
 * Current credits + plan. `balance` is the total held across both pools;
 * `spendable` is what the user can actually spend right now — it honors the
 * auto-spend rule (purchased credits are held back only for active-sub users who
 * turned auto-spend off). Gate on `spendable`, not `balance`. `planLeft` /
 * `purchasedLeft` break the total down for display.
 *
 * `spendable` comes from the spendable_credits SQL function — the SAME rule
 * debit_credits enforces — so the pre-flight check and the atomic gate can never
 * disagree.
 */
export async function getCredits(userId, supabase) {
  const empty = {
    balance: 0, spendable: 0, planLeft: 0, purchasedLeft: 0,
    plan: "free", subscription_status: "inactive",
  };
  if (!userId) return empty;
  const [{ data }, { data: spendable }] = await Promise.all([
    supabase
      .from("user_credits")
      .select("balance, subscription_balance, plan, subscription_status")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.rpc("spendable_credits", { p_user_id: userId }),
  ]);
  if (!data) return empty;
  return {
    balance: (data.subscription_balance || 0) + (data.balance || 0),
    spendable: spendable || 0,
    planLeft: data.subscription_balance || 0,
    purchasedLeft: data.balance || 0,
    plan: data.plan,
    subscription_status: data.subscription_status,
  };
}

/** True if the user has any credits left to spend (honors the auto-spend rule). */
export async function hasCredits(userId, supabase) {
  const { spendable } = await getCredits(userId, supabase);
  return spendable > 0;
}

/**
 * Reserve credits for one generation BEFORE the Fal call (atomic, no overspend).
 * ok=false means insufficient — the caller must NOT run the generation.
 */
export async function reserveGeneration({ userId, slug, action, params = {}, metadata = {} }) {
  // `params` describes the ACTUAL request (clip length, resolution, op) so a 10s
  // reel is not billed as a 5s one. Derived from the Fal payload by runFalOp.
  const credits = creditsForGeneration(slug, params);
  // An RPC error (or a thrown client) is NOT "insufficient funds" — surface it as
  // `failed` so the caller never tells the user they're out of credits when the
  // debit itself broke. (A swallowed RPC error here once masked a SQL bug as
  // "out of credits".)
  try {
    // Service role only — debit_credits EXECUTE is revoked from anon/authenticated
    // so a user can't call it directly (e.g. a negative amount to mint credits).
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("debit_credits", {
      p_user_id: userId,
      p_amount: credits,
      p_action: action,
      p_model: slug,
      p_est_cost_usd: costUsdForGeneration(slug, params),
      p_metadata: { ...metadata, ...(params.durationSec && { duration_sec: params.durationSec }) },
    });
    if (error) {
      console.error("[credits] debit_credits RPC failed:", error.message);
      return { ok: false, failed: true, balance: 0, credits, error: error.message };
    }
    const row = Array.isArray(data) ? data[0] : data;
    // The pool split (from debit_credits) lets a later refund return each portion
    // to the pool it came from. Null when the RPC predates the split columns.
    return {
      ok: !!row?.ok,
      balance: row?.balance ?? 0,
      credits,
      fromSub: row?.from_subscription ?? null,
      fromRollover: row?.from_rollover ?? null,
    };
  } catch (e) {
    console.error("[credits] reserveGeneration threw:", e?.message);
    return { ok: false, failed: true, balance: 0, credits, error: e?.message };
  }
}

/**
 * Refund a reserved generation when the Fal call fails — back to the SAME pool(s)
 * it drew from. `fromSub`/`fromRollover` come from the reservation's split; when
 * they're absent (older reservation) we fall back to the subscription pool, the
 * prior behavior.
 */
export async function refundGeneration({ userId, slug, fromSub = null, fromRollover = null, metadata = {} }) {
  const credits = creditsForGeneration(slug);
  const admin = createAdminClient();
  const meta = { ...metadata, slug, kind: "generation_failed" };

  const parts =
    fromSub != null || fromRollover != null
      ? [
          ["rollover", fromRollover ?? 0],
          ["subscription", fromSub ?? 0],
        ]
      : [["subscription", credits]];

  for (const [bucket, amount] of parts) {
    if (amount <= 0) continue;
    await admin.rpc("grant_credits", {
      p_user_id: userId,
      p_amount: amount,
      p_reason: "refund",
      p_bucket: bucket,
      p_metadata: meta,
    });
  }
}

/**
 * Post-paid debit for one LLM/chat turn. The turn already ran, so we never
 * reject — we debit the cost and floor at 0 (a final turn may run slightly past
 * the balance; the real cost is still recorded for COGS).
 */
export async function debitLLM({ userId, model, tokens, action = "chat", metadata = {} }) {
  if (!userId || !tokens) return;
  const u = normalizeUsage(tokens);
  if (!(u.totalTokens > 0)) return;
  // `total` includes thinking tokens — bill everything above input as output.
  const usage = {
    ...u,
    outputTokens: Math.max(u.outputTokens, u.totalTokens - u.inputTokens),
  };
  const credits = creditsForLLM(model, usage);
  if (!(credits > 0)) return;
  const cost = costUsdForLLM(model, usage);
  // Stamp whether these numbers came from the provider or a fallback estimate,
  // so a COGS audit can separate measured spend from guessed spend.
  metadata = {
    ...metadata,
    measured: usage.measured,
    ...(usage.cacheReadTokens > 0 && { cache_read_tokens: usage.cacheReadTokens }),
  };

  // Post-paid: the turn already ran, so a metering failure must never bubble up
  // and break the response. Log and move on.
  try {
    // Service role only — debit_credits EXECUTE is revoked from anon/authenticated.
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("debit_credits", {
      p_user_id: userId, p_amount: credits, p_action: action, p_model: model,
      p_est_cost_usd: cost, p_metadata: metadata,
    });
    if (error) {
      console.error("[credits] debitLLM debit_credits RPC failed:", error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.ok && (row?.balance ?? 0) > 0) {
      // Couldn't afford the full turn — floor to the remaining balance.
      await admin.rpc("debit_credits", {
        p_user_id: userId, p_amount: row.balance, p_action: action, p_model: model,
        p_est_cost_usd: cost, p_metadata: { ...metadata, floored: true },
      });
    }
  } catch (e) {
    console.error("[credits] debitLLM threw:", e?.message);
  }
}

/**
 * One-time signup gift (idempotent). Lands in the ROLLOVER bucket (balance) — the
 * same pool the "purchased credits" section shows — so it never expires, rolls
 * over, and survives both upgrading to Pro and canceling. Waitlist members are
 * flagged early_bird.
 */
export async function grantSignupCredits(userId, email) {
  if (!userId) return;
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("user_credits").select("user_id").eq("user_id", userId).maybeSingle();
  if (existing) return false; // already granted

  let earlyBird = false;
  if (email) {
    const { data: wl } = await admin
      .from("waitlist").select("email").eq("email", email.toLowerCase().trim()).maybeSingle();
    earlyBird = !!wl;
  }

  const { error } = await admin.from("user_credits").insert({
    user_id: userId, plan: "free", balance: SIGNUP_GRANT, early_bird: earlyBird,
  });
  if (error) {
    if (error.code === "23505") return false; // race — another request already created it
    throw error;
  }
  await admin.from("credit_ledger").insert({
    user_id: userId, delta: SIGNUP_GRANT, reason: "grant_signup",
    balance_after: SIGNUP_GRANT, metadata: { early_bird: earlyBird, bucket: "rollover" },
  });
  return true; // newly created — caller may attribute a referral
}

/**
 * Attribute a referral at signup (idempotent). Records that referredUserId was
 * referred by referrerId. No-op if the referrer is missing, equals the referred
 * user, or this user was already attributed. The reward is granted later, when
 * the referred user's first Pro invoice is paid (see grantReferralReward).
 */
export async function attributeReferral({ referrerId, referredUserId }) {
  if (!referrerId || !referredUserId || referrerId === referredUserId) return;
  const admin = createAdminClient();

  // Referrer must be a real account.
  const { data: referrer } = await admin
    .from("user_credits").select("user_id").eq("user_id", referrerId).maybeSingle();
  if (!referrer) return;

  await admin
    .from("referrals")
    .upsert(
      { referrer_id: referrerId, referred_user_id: referredUserId, status: "pending" },
      { onConflict: "referred_user_id", ignoreDuplicates: true }
    );
}

/**
 * Reward the referrer when a referred user converts to Pro (first paid invoice).
 * Grants REFERRAL_REWARD into the referrer's rollover (purchased) pool, once.
 * Idempotent: only the call that flips the row pending->rewarded grants, so the
 * webhook and the client confirm can both run safely.
 */
export async function grantReferralReward(referredUserId) {
  if (!referredUserId) return 0;
  const admin = createAdminClient();

  const { data: ref } = await admin
    .from("referrals")
    .select("id, referrer_id, status")
    .eq("referred_user_id", referredUserId)
    .maybeSingle();
  if (!ref || ref.status !== "pending") return 0;

  const { data: claimed } = await admin
    .from("referrals")
    .update({ status: "rewarded", reward_credits: REFERRAL_REWARD, rewarded_at: new Date().toISOString() })
    .eq("id", ref.id)
    .eq("status", "pending")
    .select("id");
  if (!claimed || claimed.length === 0) return 0;

  await admin.rpc("grant_credits", {
    p_user_id: ref.referrer_id, p_amount: REFERRAL_REWARD, p_reason: "grant_referral",
    p_bucket: "rollover", p_metadata: { referred_user_id: referredUserId },
  });
  return REFERRAL_REWARD;
}

/**
 * Grant a subscription's monthly credits and set the billing period. The monthly
 * bucket is RESET (use-it-or-lose-it — leftover monthly credits expire on
 * renewal); purchased top-up credits are untouched and roll over. Returns the
 * granted amount. (Upgrading to Pro also grants a separate one-time bonus — see
 * grantProSignupBonus — not a recurring boost here.)
 */
export async function grantMonthlyCredits({ userId, plan = "pro", periodStart, periodEnd }) {
  if (!userId) return 0;
  const admin = createAdminClient();

  const amount = planById(plan).monthlyGrant;

  await admin.rpc("reset_monthly_credits", {
    p_user_id: userId, p_amount: amount,
    p_metadata: { period_start: periodStart, period_end: periodEnd },
  });
  await admin.from("user_credits").update({
    plan,
    monthly_grant: amount,
    period_start: periodStart,
    period_end: periodEnd,
    subscription_status: "active",
    // A renewal is the moment a scheduled downgrade takes effect — the period the
    // user "finished out" is over, so clear the pending flag now that `plan` is set.
    pending_plan: null,
    refund_requested_at: null, // fresh period — a prior refund request no longer applies
    updated_at: new Date().toISOString(),
  }).eq("user_id", userId);
  return amount;
}

/**
 * Immediately top up a mid-cycle UPGRADE with the credit delta between the two
 * plans (e.g. Light→Pro = +2,000), landing in the EXPIRING subscription pool so it
 * spends this period and expires at renewal like the rest of the monthly grant.
 * Idempotent on the upgrade invoice id (a ledger marker) so a webhook retry or a
 * double API call can't grant it twice. No pro bonus rides along — upgrades get
 * only the delta (product decision). Returns credits granted (0 if already done or
 * not an upgrade).
 */
export async function applyUpgradeCreditDelta({ userId, fromPlan, toPlan, invoiceId }) {
  if (!userId || !invoiceId) return 0;
  const delta = planById(toPlan).monthlyGrant - planById(fromPlan).monthlyGrant;
  if (delta <= 0) return 0; // not an upgrade
  const admin = createAdminClient();

  // Idempotency: the invoice id is the natural key for this one upgrade.
  const marker = `upgrade_delta:${invoiceId}`;
  const { data: prior } = await admin
    .from("credit_ledger")
    .select("id").eq("user_id", userId).contains("metadata", { upgrade_marker: marker }).limit(1);
  if (prior && prior.length > 0) return 0;

  await admin.rpc("grant_credits", {
    p_user_id: userId, p_amount: delta, p_reason: "upgrade_delta", p_bucket: "subscription",
    p_metadata: { upgrade_marker: marker, from_plan: fromPlan, to_plan: toPlan, invoice_id: invoiceId },
  });
  return delta;
}

/**
 * One-time bonus, granted on the FIRST Pro upgrade for any user. Lands in the
 * purchased (rollover) pool so it never expires. Idempotent — a ledger marker
 * (reason "grant_pro_bonus") guarantees it lands at most once, even if the
 * webhook and the client confirm both run. Renewals skip it.
 */
export async function grantProSignupBonus(userId) {
  if (!userId) return 0;
  const admin = createAdminClient();

  const { data: prior } = await admin
    .from("credit_ledger")
    .select("id").eq("user_id", userId).eq("reason", "grant_pro_bonus").limit(1);
  if (prior && prior.length > 0) return 0; // already granted

  await admin.rpc("grant_credits", {
    p_user_id: userId, p_amount: PRO_SIGNUP_BONUS, p_reason: "grant_pro_bonus",
    p_bucket: "rollover", p_metadata: { kind: "pro_signup_bonus" },
  });
  return PRO_SIGNUP_BONUS;
}

/**
 * Resolve the PaymentIntent that paid an invoice. Modern Stripe doesn't expose the
 * PI on the invoice/charge directly — the InvoicePayment object is the supported
 * bridge. We store the PI on the payment row so refunds (which only carry the PI)
 * match deterministically. Returns null if it can't be resolved (the refund
 * handler then falls back to customer+amount for that row).
 */
async function resolveInvoicePaymentIntent(invoiceId) {
  try {
    const stripe = getStripe();
    const { data } = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 1 });
    const pi = data?.[0]?.payment?.payment_intent;
    return typeof pi === "string" ? pi : pi?.id || null;
  } catch (e) {
    console.error("[credits] resolveInvoicePaymentIntent failed:", e?.message);
    return null;
  }
}

/** Add purchased top-up credits (one-time PAYG pack — rolls over, never expires). */
export async function grantTopupCredits({ userId, credits, metadata = {} }) {
  if (!userId || !credits) return;
  const admin = createAdminClient();
  await admin.rpc("grant_credits", {
    p_user_id: userId, p_amount: credits, p_reason: "topup", p_bucket: "rollover", p_metadata: metadata,
  });
}

/**
 * Idempotently record a top-up payment and grant its credits. The payments row
 * (unique on stripe_payment_intent_id) is the dedup lock — the webhook and the
 * client confirm endpoint can both call this and credits are granted exactly
 * once. Grants only when the payment row is newly inserted.
 */
export async function recordTopupPayment({ userId, paymentIntentId, amountUsd, credits, metadata = {} }) {
  if (!userId || !paymentIntentId || !credits) return;
  const admin = createAdminClient();
  const { data: inserted } = await admin
    .from("payments")
    .upsert(
      {
        user_id: userId,
        type: "topup",
        stripe_payment_intent_id: paymentIntentId,
        stripe_pi_id: paymentIntentId, // top-ups already have the real PI
        amount_usd: amountUsd,
        credits_granted: credits,
        status: "paid",
      },
      { onConflict: "stripe_payment_intent_id", ignoreDuplicates: true }
    )
    .select("id");
  if (inserted && inserted.length > 0) {
    await grantTopupCredits({ userId, credits, metadata });
  }
}

/**
 * Idempotently record a subscription invoice payment and grant credits. Deduped on
 * the INVOICE id, which is always present and unique per invoice/renewal — unlike a
 * PaymentIntent, which recent Stripe API versions no longer expose on the Invoice
 * object. (Invoice ids are `in_…` and PaymentIntent ids `pi_…`, so they never
 * collide in the shared unique column.)
 *
 * `plan` is resolved by the webhook from the invoice's Stripe price; `billingReason`
 * is Stripe's `invoice.billing_reason` and decides what happens:
 *   - subscription_create → new subscription: grant the plan's monthly + (Pro only)
 *     the one-time signup bonus.
 *   - subscription_cycle  → renewal (incl. the renewal AFTER a scheduled downgrade):
 *     re-grant the plan's monthly. No signup bonus (idempotent + create-only anyway).
 *   - subscription_update → a mid-cycle UPGRADE's prorated invoice: record the
 *     revenue only. The credit delta is granted by applyUpgradeCreditDelta (driven
 *     from the change-plan API so it never lands on a failed payment), NOT here — a
 *     full monthly grant here would double the credits.
 */
export async function recordSubscriptionInvoice({
  userId, invoiceId, amountUsd, plan = "pro", billingReason = "subscription_cycle", periodStart, periodEnd,
}) {
  if (!userId || !invoiceId) return;
  const admin = createAdminClient();
  const isUpgradeProration = billingReason === "subscription_update";
  // Resolve + store the real PI so a future refund (which only carries the PI)
  // matches this row exactly. Dedup stays on the invoice id.
  const piId = await resolveInvoicePaymentIntent(invoiceId);
  const { data: inserted } = await admin
    .from("payments")
    .upsert(
      {
        user_id: userId,
        type: "subscription",
        stripe_payment_intent_id: invoiceId,
        stripe_invoice_id: invoiceId,
        stripe_pi_id: piId,
        amount_usd: amountUsd,
        credits_granted: 0,
        status: "paid",
      },
      { onConflict: "stripe_payment_intent_id", ignoreDuplicates: true }
    )
    .select("id");
  if (!inserted || inserted.length === 0) return; // duplicate delivery
  // Upgrade proration: revenue is recorded above; credits are the delta, granted
  // separately (and idempotently) by the change-plan flow. Do NOT grant a month here.
  if (isUpgradeProration) return;

  const granted = await grantMonthlyCredits({ userId, plan, periodStart, periodEnd });
  await admin.from("payments").update({ credits_granted: granted || 0 }).eq("stripe_invoice_id", invoiceId);
  // One-time bonus only on a brand-new Pro subscription (never on an upgrade to Pro
  // or a renewal — product decision). Idempotent regardless.
  if (billingReason === "subscription_create" && plan === "pro") await grantProSignupBonus(userId);
  // Reward whoever referred this user, now that they've converted to a paid plan.
  await grantReferralReward(userId);
}

/**
 * Reverse credits on refund — claws back only what's UNCONSUMED from the bucket
 * the purchase landed in (top-up refund → rollover pool; subscription refund →
 * subscription pool). Never drives a bucket negative. Returns credits clawed back.
 */
export async function clawbackCredits({ userId, credits, bucket = "rollover", metadata = {} }) {
  if (!userId || !credits) return 0;
  const admin = createAdminClient();
  const col = bucket === "subscription" ? "subscription_balance" : "balance";
  const { data: uc } = await admin
    .from("user_credits").select(col).eq("user_id", userId).maybeSingle();
  const clawable = Math.min(credits, uc?.[col] ?? 0);
  if (clawable <= 0) return 0;
  await admin.rpc("grant_credits", {
    p_user_id: userId, p_amount: -clawable, p_reason: "refund", p_bucket: bucket,
    p_metadata: { ...metadata, requested: credits },
  });
  return clawable;
}

/**
 * Subscription ended — drop to free and forfeit the remaining plan (expiring)
 * credits. Purchased credits (the rollover `balance`) are untouched. Idempotent:
 * once subscription_balance is 0 there's nothing left to forfeit, so a second
 * call (e.g. the webhook after the cancel endpoint) is a no-op.
 */
export async function markSubscriptionCanceled(userId) {
  if (!userId) return;
  const admin = createAdminClient();

  const { data: uc } = await admin
    .from("user_credits").select("subscription_balance, balance").eq("user_id", userId).maybeSingle();
  const forfeited = uc?.subscription_balance || 0;

  await admin.from("user_credits").update({
    plan: "free",
    subscription_status: "canceled",
    monthly_grant: 0,
    subscription_balance: 0,
    stripe_subscription_id: null,
    period_end: null,
    refund_requested_at: null,
    updated_at: new Date().toISOString(),
  }).eq("user_id", userId);

  if (forfeited > 0) {
    await admin.from("credit_ledger").insert({
      user_id: userId, delta: -forfeited, reason: "cancel_forfeit",
      balance_after: uc?.balance || 0, metadata: { bucket: "subscription" },
    });
  }
}
