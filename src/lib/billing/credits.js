/**
 * Server-side credit metering — thin wrappers over the debit_credits /
 * grant_credits Postgres RPCs. Server-only (grants use the service role to
 * bypass RLS). Credit costs come from creditConfig.js (the pricing source).
 */

import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import {
  TRIAL_GRANT,
  PLANS,
  PAID_PLAN_IDS,
  planById,
  REFERRAL_REWARD,
  REFERRAL_FRIEND_REWARD,
  REFERRAL_HOLD_DAYS,
  referralHoldOutcome,
  usdToCredits,
  BUNDLED_ACTIONS,
  creditsForGeneration,
  costUsdForGeneration,
  creditsForLLM,
  costUsdForLLM,
  creditsForScrape,
  SCRAPE_COST_USD,
  SCRAPE_MODEL_SLUG,
  creditsForWebSearch,
  costUsdForWebSearch,
  tavilyCreditsFor,
  WEB_SEARCH_MODEL_SLUG,
} from "./creditConfig";
import { normalizeUsage } from "./usage";
import { getUsageMeter } from "./usageContext";
import { recordPublicSpend } from "./publicSpend";
import { startTrial } from "./trialStore";

/**
 * Build a `meter` object for a Fal generation from a tool's context. Returns
 * undefined when there's no user (e.g. background/creative-phase jobs) so those
 * paths run unmetered.
 */
export const meterFor = (context, action, { comped = false } = {}) =>
  context?.userId && context?.supabase
    ? {
        userId: context.userId,
        supabase: context.supabase,
        action,
        // Record the COGS, charge nobody. See recordCompedCost.
        comped,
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
export const meterForLLM = (context, action = "chat", { comped = false } = {}) =>
  context?.userId && context?.supabase
    ? { userId: context.userId, supabase: context.supabase, action, comped }
    : undefined;

/**
 * Record what a call cost US without charging the USER — the ledger row for work
 * we give away (today: everything the onboarding brand import does).
 *
 * WHY NOT JUST SKIP THE METER: dropping the meter would make the work free AND
 * INVISIBLE. The router would log an UNMETERED warning on every onboarding call,
 * meterCoverage would have to whitelist the files, and — the part that actually
 * matters — the COGS of acquiring a user would vanish from the one table that
 * knows what we spend. Onboarding is not free to us, it is free to them, and
 * those are different facts that both need recording.
 *
 * `delta: 0` is the whole trick. Every balance reader sums `delta`, so a zero
 * row cannot move a balance no matter who reads it, while `est_cost_usd` carries
 * the real number so a COGS roll-up that sums that column is correct without
 * knowing comps exist. `reason: 'comp'` (not 'debit') keeps it out of any
 * spend-by-user query that filters on debits, and `would_have_charged` records
 * what we chose not to bill, which is the number that tells us whether the
 * giveaway is sized right.
 *
 * Never throws — same contract as the debit path it replaces. A failed comp row
 * costs us a dashboard line, and must never break the user's onboarding.
 */
export async function recordCompedCost({ userId, action, model, costUsd, metadata = {}, bundled = false }) {
  if (!userId || !(costUsd > 0)) return;
  try {
    const admin = createAdminClient();
    // delta is 0, so balance_after IS the current balance — read it so the
    // ledger stays a continuous story rather than a row with a hole in it.
    const { data } = await admin
      .from("user_credits")
      .select("balance, subscription_balance")
      .eq("user_id", userId)
      .maybeSingle();
    const { error } = await admin.from("credit_ledger").insert({
      user_id: userId,
      delta: 0,
      reason: "comp",
      action,
      model,
      est_cost_usd: costUsd,
      balance_after: (data?.balance || 0) + (data?.subscription_balance || 0),
      // `bundled` and `comped` are BOTH zero-credit rows carrying a real cost, and
      // they are not the same claim. Comped = we chose to give this away (onboarding).
      // Bundled = the charge rounded to nothing because a parent action already
      // billed for it (see BUNDLED_ACTIONS). Both must reach /admin/cogs, which is
      // why they share reason "comp"; only the metadata tells them apart, so a
      // margin question can ask which kind of free this was.
      metadata: bundled
        ? { ...metadata, bundled: true, would_have_charged: usdToCredits(costUsd, { allowZero: true }) }
        : { ...metadata, comped: true, would_have_charged: usdToCredits(costUsd) },
    });
    if (error) console.error("[credits] recordCompedCost insert failed:", error.message);
  } catch (e) {
    console.error("[credits] recordCompedCost threw:", e?.message);
  }
}

/**
 * Normalize a Vercel AI SDK usage object (inputTokens/outputTokens/reasoningTokens,
 * or the older promptTokens/completionTokens) and post-paid debit it. Called by the
 * router after every metered LLM call. No-op without a meter or usage. `model` is a
 * model-registry key (LLM_PRICES key). Never throws (debitLLM swallows).
 */
export async function recordLLMUsage({ meter, model, usage }) {
  if (!meter || !usage) return;
  const u = normalizeUsage(usage);
  if (!(u.totalTokens > 0) && !(u.outputTokens > 0)) return;
  // Pre-signup / free-tool scope: record the COGS, charge nobody.
  if (!meter.userId && meter.publicSource) {
    return recordPublicSpend({
      source: meter.publicSource,
      action: meter.action || null,
      model,
      costUsd: costUsdForLLM(model, u),
      metadata: {
        measured: u.measured,
        input_tokens: u.inputTokens,
        output_tokens: u.outputTokens,
      },
    });
  }
  if (!meter.userId) return;
  await debitLLM({
    userId: meter.userId,
    model,
    action: meter.action || "chat",
    tokens: u,
    comped: meter.comped,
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
  // Stamped on the debit row so a later refund can find THIS row and reverse its
  // recorded cost. Matching on (user, slug, newest) instead would pick the wrong
  // row whenever a user has two generations in flight.
  const reservationId = crypto.randomUUID();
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
      p_metadata: {
        ...metadata,
        reservation_id: reservationId,
        ...(params.durationSec && { duration_sec: params.durationSec }),
      },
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
      reservationId,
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
 *
 * Also reverses the COGS the reservation recorded. The credits came back but the
 * debit row kept its `est_cost_usd`, so every failed generation went on inflating
 * AI cost and deflating margin on /admin/revenue and /admin/cogs — we were
 * reporting money spent on generations that never happened.
 */
export async function refundGeneration({
  userId, slug, reservationId = null, fromSub = null, fromRollover = null, metadata = {},
  // The SAME params the reservation was priced from. Only the legacy no-split
  // path below re-derives a number, but it has to re-derive the RIGHT one: video
  // is billed per second, so re-pricing a 10s clip without its duration refunds
  // the 5s baseline and quietly keeps half the user's credits on OUR failure.
  params = {},
}) {
  const credits = creditsForGeneration(slug, params);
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

  await reverseRecordedCost(admin, userId, reservationId);
}

/**
 * Zero the `est_cost_usd` on the debit this refund undoes, keeping the original
 * figure in metadata. Zeroing rather than filtering on read means every consumer
 * that sums the column is correct by default, including ones written later.
 */
async function reverseRecordedCost(admin, userId, reservationId) {
  if (!reservationId) return; // Pre-reservation-id caller; nothing to match on.
  try {
    const { data, error } = await admin
      .from("credit_ledger")
      .select("id, est_cost_usd, metadata")
      .eq("user_id", userId)
      .eq("reason", "debit")
      .eq("metadata->>reservation_id", reservationId)
      .limit(1);
    if (error) throw new Error(error.message);

    const row = data?.[0];
    if (!row || Number(row.est_cost_usd || 0) === 0) return;

    const { error: updateErr } = await admin
      .from("credit_ledger")
      .update({
        est_cost_usd: 0,
        metadata: { ...(row.metadata || {}), cogs_reversed_usd: Number(row.est_cost_usd) },
      })
      .eq("id", row.id);
    if (updateErr) throw new Error(updateErr.message);
  } catch (e) {
    // The credits are already back, which is what the user feels. A stale cost
    // row only skews an internal dashboard, so never fail the refund over it.
    console.error("[credits] COGS reversal failed:", e?.message);
  }
}

/**
 * Post-paid debit for one LLM/chat turn. The turn already ran, so we never
 * reject — we debit the cost and floor at 0 (a final turn may run slightly past
 * the balance; the real cost is still recorded for COGS).
 */
export async function debitLLM({ userId, model, tokens, action = "chat", metadata = {}, comped = false }) {
  if (!userId || !tokens) return;
  const u = normalizeUsage(tokens);
  if (!(u.totalTokens > 0)) return;
  // `total` includes thinking tokens — bill everything above input as output.
  const usage = {
    ...u,
    outputTokens: Math.max(u.outputTokens, u.totalTokens - u.inputTokens),
  };
  // Bundled actions (classify, titler) may round to zero credits — they run inside
  // a chat turn that already bills. Everything else keeps the 1-credit floor.
  const isBundled = BUNDLED_ACTIONS.has(action);
  const credits = creditsForLLM(model, usage, { allowZero: isBundled });
  const cost = costUsdForLLM(model, usage);
  // Stamp the TOKENS THE CHARGE WAS DERIVED FROM, not just the dollar figure.
  //
  // The ledger used to record a cost with nothing to check it against, and that
  // is how a 10x overcharge sat in production unnoticed: every row looked
  // plausible because a row is just a number. With the breakdown here, a wrong
  // bill is arithmetic anyone can redo against LLM_PRICES.
  //
  // `cache_read_tokens` is the specific canary — prompt caching is on, so a chat
  // turn reporting ZERO cache reads means either the breakpoint stopped working
  // or the split is being dropped on the way to pricing again. Written
  // unconditionally for that reason: an absent key is indistinguishable from an
  // uncached turn, which is what hid this the first time.
  metadata = {
    ...metadata,
    measured: usage.measured,
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    cache_read_tokens: usage.cacheReadTokens,
    cache_write_tokens: usage.cacheWriteTokens,
  };

  // Comped AFTER the math, never before: the comp row carries the same tokens,
  // the same cost, and the same cache breakdown a real debit would have, so a
  // COGS audit reads both kinds of row identically.
  if (comped) return recordCompedCost({ userId, action, model, costUsd: cost, metadata });

  // ⚠️ ZERO CREDITS IS NOT ZERO COST, AND THIS BRANCH IS THE ONLY THING THAT KEEPS
  // THE DIFFERENCE VISIBLE. debit_credits returns early on p_amount <= 0 and writes
  // NO ledger row, so before this existed a bundled call would have spent real
  // money at Anthropic and left nothing behind for /admin/cogs to find — the exact
  // shape of leak the metering work was done to end. Record the cost, skip the
  // balance. `classify` alone is ~$2.53 of lifetime COGS that would have vanished.
  if (!(credits > 0)) {
    return recordCompedCost({ userId, action, model, costUsd: cost, metadata, bundled: true });
  }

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
 * Post-paid debit for `pages` Firecrawl page fetches. Same contract as debitLLM:
 * the fetch already happened, so this never rejects and never throws — it records
 * what we were billed and floors at the remaining balance.
 *
 * Debit only pages that actually CAME BACK. A scrape that errored is not a page
 * we can charge for, and charging for it would bill the user for our outage.
 */
export async function debitScrape({ userId, pages = 1, action = "scrape", metadata = {}, comped = false }) {
  if (!userId || !(pages > 0)) return;
  // A page is $0.001, so at the $0.01 peg even a 7-page brand import rounds to
  // zero credits. `scrape` is in BUNDLED_ACTIONS for exactly that reason: it never
  // runs on its own, only inside a page read or a brand import that bills.
  const isBundled = BUNDLED_ACTIONS.has(action);
  const credits = creditsForScrape(pages, { allowZero: isBundled });
  const cost = SCRAPE_COST_USD * pages;
  if (comped) {
    return recordCompedCost({
      userId, action, model: SCRAPE_MODEL_SLUG, costUsd: cost,
      metadata: { ...metadata, pages, measured: true },
    });
  }
  // Zero credits, real cost — record it so Firecrawl spend stays on /admin/cogs.
  // See the same branch in debitLLM for why this cannot just return.
  if (!(credits > 0)) {
    return recordCompedCost({
      userId, action, model: SCRAPE_MODEL_SLUG, costUsd: cost, bundled: true,
      metadata: { ...metadata, pages, measured: true },
    });
  }
  try {
    const admin = createAdminClient();
    const args = {
      p_user_id: userId, p_amount: credits, p_action: action, p_model: SCRAPE_MODEL_SLUG,
      p_est_cost_usd: cost,
      // `measured: true` — pages fetched is a count we observed, not a token
      // estimate, so this never lands in the "estimated" column of the COGS roll-up.
      p_metadata: { ...metadata, pages, measured: true },
    };
    const { data, error } = await admin.rpc("debit_credits", args);
    if (error) {
      console.error("[credits] debitScrape debit_credits RPC failed:", error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.ok && (row?.balance ?? 0) > 0) {
      await admin.rpc("debit_credits", {
        ...args, p_amount: row.balance, p_metadata: { ...args.p_metadata, floored: true },
      });
    }
  } catch (e) {
    console.error("[credits] debitScrape threw:", e?.message);
  }
}

/**
 * Debit a scrape against whatever usage-meter scope is currently open — the
 * one line every Firecrawl call site calls.
 *
 * Reads the AsyncLocalStorage meter rather than taking a userId, because the
 * scrape sites sit deep inside call trees (an analyzer pipeline, a chat tool, a
 * brand import) that already open a scope at their entry point. Threading a
 * userId down to each of them is exactly the plumbing runWithUsageMeter exists
 * to avoid. No scope (background job, unauthenticated) = no charge, same rule as
 * every other meter here.
 *
 * The row is logged under its OWN action ("scrape"), not the surrounding one, so
 * Firecrawl spend is legible as a line item instead of disappearing into `chat`.
 * The originating action is kept in metadata for per-feature attribution.
 */
export async function recordScrapeUsage({ pages = 1, via } = {}) {
  const meter = getUsageMeter();
  if (!(pages > 0)) return;
  // Pre-signup / free-tool scope: nobody to bill, but the pages still cost us.
  if (!meter?.userId && meter?.publicSource) {
    return recordPublicSpend({
      source: meter.publicSource,
      action: "scrape",
      model: SCRAPE_MODEL_SLUG,
      costUsd: SCRAPE_COST_USD * pages,
      metadata: { pages, via: via || meter.action || null, measured: true },
    });
  }
  if (!meter?.userId) return;
  await debitScrape({
    userId: meter.userId,
    pages,
    comped: meter.comped,
    metadata: { via: via || meter.action || "chat" },
  });
}

/**
 * Post-paid debit for `searches` Tavily web searches. Same contract as
 * debitScrape: the search already happened, so this never rejects and never
 * throws — it records what we were billed and floors at the remaining balance.
 *
 * Bill per SEARCH ISSUED, not per result kept. Tavily charges for the call, and
 * two of our three call sites throw most of the results away — funnelEstimator-
 * Grounded filters six results down to four and drops anything below its
 * authority bar. Billing on what survived the filter would undercount every
 * search that returned mostly blog spam, which is exactly the expensive case.
 *
 * A search that THREW is not billed, same rule as a scrape that errored: Tavily
 * does not charge for a call that failed, and neither should we.
 */
export async function debitWebSearch({
  userId,
  searches = 1,
  depth = "advanced",
  action = "web_search",
  metadata = {},
  comped = false,
}) {
  if (!userId || !(searches > 0)) return;
  const credits = creditsForWebSearch(searches, depth);
  const cost = costUsdForWebSearch(searches, depth);
  if (comped) {
    return recordCompedCost({
      userId, action, model: WEB_SEARCH_MODEL_SLUG, costUsd: cost,
      metadata: { ...metadata, searches, depth, tavily_credits: tavilyCreditsFor(searches, depth), measured: true },
    });
  }
  try {
    const admin = createAdminClient();
    const args = {
      p_user_id: userId, p_amount: credits, p_action: action, p_model: WEB_SEARCH_MODEL_SLUG,
      p_est_cost_usd: cost,
      // `measured: true` — searches issued is a count we observed, not a token
      // estimate, so this never lands in the "estimated" column of the roll-up.
      // `tavily_credits` is what to reconcile against Tavily's own dashboard;
      // our dollar figure is derived from it and the rate can drift.
      p_metadata: {
        ...metadata, searches, depth, tavily_credits: tavilyCreditsFor(searches, depth), measured: true,
      },
    };
    const { data, error } = await admin.rpc("debit_credits", args);
    if (error) {
      console.error("[credits] debitWebSearch debit_credits RPC failed:", error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.ok && (row?.balance ?? 0) > 0) {
      await admin.rpc("debit_credits", {
        ...args, p_amount: row.balance, p_metadata: { ...args.p_metadata, floored: true },
      });
    }
  } catch (e) {
    console.error("[credits] debitWebSearch threw:", e?.message);
  }
}

/**
 * Debit a web search against whatever usage-meter scope is currently open — the
 * one line every Tavily call site calls.
 *
 * Reads the AsyncLocalStorage meter for the same reason recordScrapeUsage does:
 * the search sites sit deep inside call trees that already open a scope at their
 * entry point (runBlot for the tool and the CPA cascade, the chat route's own
 * runWithUsageMeter for the prompt-injection prefetch). No scope = no charge.
 *
 * The row is logged under its OWN action ("web_search"), not the surrounding
 * one, so Tavily spend is legible as a line item instead of disappearing into
 * `chat`. The originating action is kept in metadata for per-feature attribution
 * — which is the whole point here, since the three call sites have very
 * different cost profiles and only one of them is cached.
 */
export async function recordWebSearchUsage({ searches = 1, depth = "advanced", via } = {}) {
  const meter = getUsageMeter();
  if (!(searches > 0)) return;
  if (!meter?.userId && meter?.publicSource) {
    return recordPublicSpend({
      source: meter.publicSource,
      action: "web_search",
      model: WEB_SEARCH_MODEL_SLUG,
      costUsd: costUsdForWebSearch(searches, depth),
      metadata: { searches, depth, via: via || meter.action || null, measured: true },
    });
  }
  if (!meter?.userId) return;
  await debitWebSearch({
    userId: meter.userId,
    searches,
    depth,
    comped: meter.comped,
    metadata: { via: via || meter.action || "chat" },
  });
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

  // ⚠️ BEFORE THE EARLY RETURN, DELIBERATELY. The trial clock has to be recorded
  // on every signup, including one whose credit row already exists — the two are
  // keyed differently (credits by user_id, the trial by EMAIL) and only the email
  // key survives an account deletion. Putting this after the `existing` check
  // would silently skip the clock for anyone whose row was created by another
  // path, which is the one person who most needs a start date on file.
  //
  // startTrial never overwrites an existing row, so a returning user resumes the
  // remainder of their original window rather than getting a fresh seven days.
  // It also never throws — a signup must not fail over bookkeeping.
  await startTrial({ userId, email });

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
    user_id: userId, plan: "free", balance: TRIAL_GRANT, early_bird: earlyBird,
  });
  if (error) {
    if (error.code === "23505") return false; // race — another request already created it
    throw error;
  }
  await admin.from("credit_ledger").insert({
    user_id: userId, delta: TRIAL_GRANT, reason: "grant_signup",
    balance_after: TRIAL_GRANT, metadata: { early_bird: earlyBird, bucket: "rollover" },
  });
  return true; // newly created — caller may attribute a referral
}

/**
 * Attribute a referral at signup (idempotent). Records that referredUserId was
 * referred by referrerId. No-op if the referrer is missing, equals the referred
 * user, or this user was already attributed. Rewards are granted later: the
 * friend's when their first paid invoice lands, the referrer's after the hold.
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
 * Referral lifecycle, in the `referrals.status` column:
 *
 *   pending     attributed at signup, friend has not paid
 *   qualifying  friend paid and HAS their half; referrer's half is on the clock
 *   rewarded    hold elapsed cleanly, referrer has been paid
 *   void        the qualifying invoice was refunded, referrer is never paid
 *
 * `status` is a plain text column with no CHECK constraint, so the two new
 * values need no migration. Both terminal states are FINAL: nothing in this file
 * moves a row back out of them, which is what makes each payout land once.
 */

/**
 * The friend's half, paid the moment they convert on any paid plan. Also starts
 * the referrer's hold by moving the row pending -> qualifying.
 *
 * Idempotent: only the call that wins the conditional claim grants, so a double
 * webhook delivery and the client confirm can both run safely. The grant sits
 * AFTER the claim for exactly that reason. Renewal invoices call this too and
 * no-op, because the row is no longer `pending`.
 *
 * Returns the friend's reward, or 0 when there was nothing to pay.
 */
export async function grantReferralFriendReward(referredUserId) {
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
    .update({ status: "qualifying" })
    .eq("id", ref.id)
    .eq("status", "pending")
    .select("id");
  if (!claimed || claimed.length === 0) return 0;

  await admin.rpc("grant_credits", {
    p_user_id: referredUserId, p_amount: REFERRAL_FRIEND_REWARD, p_reason: "grant_referral_friend",
    p_bucket: "rollover", p_metadata: { referrer_id: ref.referrer_id, side: "friend" },
  });
  return REFERRAL_FRIEND_REWARD;
}

/**
 * The referrer's half, released once the friend's qualifying invoice has stood
 * unrefunded for REFERRAL_HOLD_DAYS.
 *
 * ⚠️ NO LONGER A CRON. It is called per-user from settleCreditCycle when that
 * referrer next spends, because nothing happens on day 30 that the referrer needs
 * to see before they are next in the app — and a nightly sweep of every referral
 * on the platform to find the handful that matured is work nobody asked for. Pass
 * `referrerId` to scope it to one person; omit it for the full sweep (a backfill
 * or an admin tool).
 *
 * The hold is measured from the PAYMENT, not from the referral row, and read
 * from the `payments` table rather than a column of our own. That is what keeps
 * this migration-free, and it also collapses the two questions into one lookup:
 * the row that tells us WHEN they paid is the same row whose `status` tells us
 * whether it was refunded (the charge.refunded webhook writes it).
 *
 * Anything other than a clean `paid` voids the referrer's half — a partial
 * refund counts. We only pay on an invoice that stood.
 *
 * Never subtracts credits. A referral that doesn't survive the hold is simply
 * never granted, and the friend keeps their half either way.
 *
 * @param {Date} [now]
 * @param {{ referrerId?: string }} [opts] - scope to one referrer's rewards
 * @returns {{ released: number, voided: number, held: number, errors: object[] }}
 */
export async function releaseMaturedReferralRewards(now = new Date(), { referrerId = null } = {}) {
  const admin = createAdminClient();
  const result = { released: 0, voided: 0, held: 0, errors: [] };

  let query = admin
    .from("referrals")
    .select("id, referrer_id, referred_user_id")
    .eq("status", "qualifying");
  if (referrerId) query = query.eq("referrer_id", referrerId);

  const { data: rows, error } = await query;
  if (error) throw new Error(`referral query failed: ${error.message}`);
  if (!rows || rows.length === 0) return result;

  // One lookup for every friend's subscription payments, then the EARLIEST per
  // friend — that first invoice is the conversion the hold is measured from.
  // A renewal 30 days later must not be mistaken for it.
  const { data: pays } = await admin
    .from("payments")
    .select("user_id, status, created_at")
    .in("user_id", rows.map((r) => r.referred_user_id))
    .eq("type", "subscription")
    .order("created_at", { ascending: true });

  const firstPayment = {};
  for (const p of pays || []) {
    if (!firstPayment[p.user_id]) firstPayment[p.user_id] = p;
  }

  for (const ref of rows) {
    try {
      const outcome = referralHoldOutcome(firstPayment[ref.referred_user_id], now.getTime());

      // No payment row behind a qualifying referral means the two writes are out
      // of step. Leave it alone and say so rather than paying on an assumption.
      if (outcome === "unknown") {
        result.errors.push({ referralId: ref.id, reason: "no usable subscription payment" });
        continue;
      }

      if (outcome === "void") {
        await admin.from("referrals").update({ status: "void" }).eq("id", ref.id).eq("status", "qualifying");
        result.voided++;
        continue;
      }

      if (outcome === "hold") {
        result.held++;
        continue;
      }

      const { data: claimed } = await admin
        .from("referrals")
        .update({ status: "rewarded", reward_credits: REFERRAL_REWARD, rewarded_at: now.toISOString() })
        .eq("id", ref.id)
        .eq("status", "qualifying")
        .select("id");
      if (!claimed || claimed.length === 0) continue; // another run took it

      await admin.rpc("grant_credits", {
        p_user_id: ref.referrer_id, p_amount: REFERRAL_REWARD, p_reason: "grant_referral",
        p_bucket: "rollover",
        p_metadata: { referred_user_id: ref.referred_user_id, side: "referrer", held_days: REFERRAL_HOLD_DAYS },
      });
      result.released++;
    } catch (e) {
      result.errors.push({ referralId: ref.id, reason: e?.message });
    }
  }

  return result;
}

/**
 * Grant a subscription's monthly credits and set the CREDIT CYCLE. The monthly
 * bucket is RESET (use-it-or-lose-it — leftover monthly credits expire at the end
 * of the cycle); purchased top-up credits are untouched and roll over. Returns the
 * granted amount.
 *
 * `periodStart`/`periodEnd` are the CREDIT cycle, always ~1 month apart — NOT the
 * Stripe billing period, which is 6 months for a semi-annual subscriber. Callers
 * pass the cycle; this function only stores what it's handed.
 *
 * `cycleMarker`, when given, makes the grant idempotent: a ledger row already
 * carrying it means this cycle was granted and we return 0 without touching the
 * balance. The renewal webhook doesn't need it (Stripe event ids are already
 * deduped upstream); the grant-credit-cycles cron does, because it can run twice
 * against the same due cycle.
 */
export async function grantMonthlyCredits({ userId, plan = "pro", periodStart, periodEnd, cycleMarker }) {
  if (!userId) return 0;
  const admin = createAdminClient();

  const amount = planById(plan).monthlyGrant;

  if (cycleMarker) {
    const { data: prior } = await admin
      .from("credit_ledger")
      .select("id")
      .eq("user_id", userId)
      .contains("metadata", { cycle_marker: cycleMarker })
      .limit(1);
    if (prior && prior.length > 0) return 0;
  }

  await admin.rpc("reset_monthly_credits", {
    p_user_id: userId, p_amount: amount,
    p_metadata: { period_start: periodStart, period_end: periodEnd, ...(cycleMarker && { cycle_marker: cycleMarker }) },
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
 * plans (e.g. Light→Pro = +23,000), landing in the EXPIRING subscription pool so it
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
  userId, invoiceId, amountUsd, plan = null, billingReason = "subscription_cycle", periodStart, periodEnd,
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

  // Paid, but we can't tell for which plan (resolveInvoicePlan returns null rather
  // than guessing). Revenue is recorded above; granting a guess would either short
  // them or hand out a bigger plan's credits. Loud, so the price config gets fixed.
  if (!PAID_PLAN_IDS.includes(plan)) {
    console.error(`[billing] invoice ${invoiceId} for ${userId}: plan unknown (${plan}), no credits granted. Check STRIPE_PRICE_* against this subscription's price.`);
    return;
  }

  const granted = await grantMonthlyCredits({ userId, plan, periodStart, periodEnd });
  await admin.from("payments").update({ credits_granted: granted || 0 }).eq("stripe_invoice_id", invoiceId);
  // If this user arrived on a referral link, their half lands now that they've
  // paid. The referrer's half waits out the hold and is released by the cron.
  await grantReferralFriendReward(userId);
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
