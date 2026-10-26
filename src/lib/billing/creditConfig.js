/**
 * Credit pricing — the single source of truth for what everything costs.
 *
 * Peg: 1 credit = $0.01 of our real AI cost. Every action's credit cost is its
 * provider cost × 100, so expensive models simply deduct more credits. Chat,
 * image, and video all run through the same meter.
 *
 * ⚠️ THIS PEG WAS 1000 ($0.001/credit) AND MOVED TO 100 ON 2026-08-31. The old
 * note here argued 1000 was structurally necessary, so read why that stopped
 * being true before moving it back.
 *
 * The old argument: the unit must stay under the cheapest thing we sell, or
 * `Math.max(1, ceil(...))` rounds every cheap action up to a full unit. It cited
 * a chat turn costing $0.0021 billing a whole cent, a 376% overcharge. That
 * number is now historical — it was measured before the tool surface and system
 * prompt grew. A chat turn today averages **$0.119** and an ad image $0.096
 * (n = 1,578 and 731 real ledger rows). The things we actually sell got two
 * orders of magnitude more expensive, so a one-cent unit is no longer coarse
 * relative to them: a turn bills ~12 credits and an image ~10.
 *
 * ⚠️ BUT THE CHEAPER-MODEL SIGNAL DID NARROW, AND HALF OF IT IS GONE. On one
 * realistic turn the PREMIUM tier still separates cleanly — Sonnet 4, o4-mini 6,
 * Opus 7, GPT-5.2 10 — so the tier where a user actually picks a model still
 * passes a price cut through as a smaller number. The FAST tier collapses:
 * claude-haiku and gemini-3.1-flash-lite both bill 1 credit despite a 3.7x cost
 * gap, and at the old peg they billed 13 and 4. That is a real loss, accepted
 * because fast-tier calls are the bundled ones (classify, titler) that now bill
 * ZERO anyway — nobody was reading those credits. If the fast tier ever becomes
 * a user-facing choice, this is the reason to revisit the peg.
 *
 * What DID have to change is the rounding, because `ceil` with a floor of 1 at
 * this unit really does overcharge. Measured over all 4,092 debit rows:
 *
 *   ceil + floor of 1, peg 100     $310.63 billed vs $289.89 true   +7.16%
 *   round-to-nearest, no floor     $286.47                          −1.18%
 *   round-to-nearest, floor 1,
 *     zero allowed for BUNDLED     $286.86                          −1.04%   ← shipped
 *
 * The last rule is the one below. We absorb ~1% rather than overcharge ~7%, and
 * the floor means nothing a USER can trigger is ever free (background removal at
 * $0.002 would otherwise round to nothing and be loopable).
 *
 * WHY NOT GO COARSER STILL: at 1 credit = $0.10 a plan reads 130 instead of
 * 1,300, but a chat turn and an image both bill 1 credit and a cheaper model
 * stops reaching the user as a cheaper bill. 100 is the coarsest peg where the
 * two things people actually buy still carry two significant figures.
 *
 * Margin is unaffected either way — credits are DERIVED from actual COGS, so the
 * markup (4.5x Light / 3.3x Pro) is a property of the plan price, not the unit.
 * That markup is the WORST case: it only lands if a user burns every credit they
 * were granted, which nobody does. Semi-annual trades some of it for cash upfront
 * (3.8x Light / 2.8x Pro at the discounted rate).
 *
 * Changing a price = editing this file. Nothing else hardcodes credit costs.
 */

import { normalizeUsage } from "./usage";

export const CREDITS_PER_USD = 100; // 1 credit = $0.01 COGS

/**
 * Ledger reasons that represent REAL PROVIDER SPEND — what /admin/cogs and
 * /admin/revenue must sum to answer "what did we pay Anthropic, Fal, Firecrawl
 * and Tavily".
 *
 * `comp` belongs here even though the user was charged nothing. A comped call
 * (onboarding's brand import) still bills US at full rate — the giveaway moves
 * who pays, not whether anyone does. Both dashboards used to filter on `debit`
 * alone, so the moment onboarding went free its COGS would have vanished from
 * the two pages whose entire job is counting it, making margin look better
 * exactly where we started spending money to acquire users.
 *
 * Grants and refunds stay out: those are credit movements, not provider spend.
 */
export const COGS_LEDGER_REASONS = ["debit", "comp"];

/**
 * Actions whose charge is allowed to round to ZERO credits.
 *
 * ⚠️ EVERY ONE OF THESE IS AN INTERNAL CALL THAT RUNS INSIDE A PARENT ACTION
 * THAT ALREADY BILLS. That is the entire justification, and it is the test a new
 * entry has to pass. `classify` and `titler` run inside a chat turn charged at
 * ~12 credits; `scrape` runs inside a page read charged at ~8. Zeroing them is
 * bundling, not a giveaway — the parent already carries the cost, and the user
 * stops seeing three sub-cent line items they never asked for.
 *
 * ⚠️ NEVER ADD AN ACTION A USER CAN TRIGGER DIRECTLY. Anything reachable from a
 * button is loopable, and a loopable action that bills nothing is an unbounded
 * spend with no error and no ledger signal. Background removal ($0.002) is the
 * live example: it rounds to zero at this peg and is deliberately NOT here, so
 * the floor below charges it 1 credit.
 *
 * What zero does NOT mean: unrecorded. debitLLM/debitScrape still write a ledger
 * row carrying `est_cost_usd`, so /admin/cogs sees the real spend. Only the
 * user's balance is left alone. Measured cost of that choice: ~$3.18 of $289.89
 * lifetime COGS, 94% of it `classify`.
 */
export const BUNDLED_ACTIONS = new Set(["classify", "titler", "scrape"]);

/**
 * Convert a real dollar cost to credits.
 *
 * Round-to-NEAREST, not ceil: at 1 credit = $0.01, always rounding up overcharges
 * by 7.16% across real usage (see the peg note at the top of this file). Nearest
 * lands at −1.04%, which is the direction to be wrong on a bill.
 *
 * The floor of 1 stands for everything EXCEPT the bundled internal actions above,
 * so no user-triggerable action can ever cost nothing.
 */
export const usdToCredits = (usd, { allowZero = false } = {}) => {
  const credits = Math.round((usd || 0) * CREDITS_PER_USD);
  return allowZero ? credits : Math.max(1, credits);
};

// ── Plans ────────────────────────────────────────────────────────────

export const PLANS = {
  // `credits` here MIRRORS TRIAL_GRANT (defined further down, so it can't be
  // referenced from this literal without a TDZ error). It is display-only — the
  // actual grant is read from TRIAL_GRANT — but it feeds the plan-comparison UI,
  // so the two must move together. monthlyGrant stays 0: the signup gift is
  // one-time and lands in the rollover pool, it is not a recurring allotment.
  free: { id: "free", label: "Free", credits: 1500, monthlyGrant: 0, priceUsd: 0 },
  // ⚠️ REPRICED 2026-10-05: Light $59 ($49/mo on six months) / 2,200 credits, Pro $149
  // ($119/mo on six months) / 6,000. Sized from a modeled month at measured unit costs
  // (see planCapacity), not from what anyone happened to use: almost all ledger spend
  // to date is our own test accounts.
  //
  // ⚠️ THESE GRANTS ASSUME THE LIGHTER AGENT SCHEDULE (a quick daily check, a full Opus
  // read weekly on Light and twice a week on Pro). On the schedule live today, a full
  // read every morning, one campaign's agent alone is ~1,900 credits a month and a
  // Light user runs dry around day 25. The schedule change is the next piece of work.
  //
  // ⚠️ `liveCampaigns` is what the card states and planCapacity reserves credits for.
  // Nothing enforces it yet; the cap ships with the agent schedule work.
  light: {
    id: "light",
    label: "Light",
    credits: 2200,
    monthlyGrant: 2200, // re-granted each CREDIT CYCLE (always monthly, see below)
    priceUsd: 59,
    liveCampaigns: 1,
    stripePriceId: process.env.STRIPE_PRICE_LIGHT,
    semiAnnual: { totalUsd: 294, stripePriceId: process.env.STRIPE_PRICE_LIGHT_6MO },
  },
  pro: {
    id: "pro",
    label: "Pro",
    credits: 6000,
    monthlyGrant: 6000,
    priceUsd: 149,
    liveCampaigns: 3,
    stripePriceId: process.env.STRIPE_PRICE_PRO,
    semiAnnual: { totalUsd: 714, stripePriceId: process.env.STRIPE_PRICE_PRO_6MO },
  },
};

/** The ordered set of PAID plans, cheapest first. Drives upgrade/downgrade tiering
 *  and the pricing UI so adding a tier is a one-line change here. */
export const PAID_PLAN_IDS = ["light", "pro"];

// ── Billing intervals ────────────────────────────────────────────────
/**
 * A plan is sold on one of two BILLING intervals, but credits always land on a
 * MONTHLY cycle. Those are deliberately separate clocks:
 *
 *   billing interval — how often Stripe charges (1 month, or 6 months upfront)
 *   credit cycle     — how often the expiring plan pool resets (always 1 month)
 *
 * Collapsing them would mean a semi-annual subscriber gets six months of credits
 * in one drop, and can burn six months of our COGS in week one and then sit dry
 * for five. Instead the monthly renewal invoice grants for monthly subscribers,
 * and the grant-credit-cycles cron does it for semi-annual ones.
 *
 * Consequence for anything reading `user_credits`: `period_start`/`period_end`
 * are the CREDIT CYCLE (always ~1 month out), never the Stripe billing date. The
 * Stripe renewal date is read live and surfaced separately as `renewsOn`.
 */
export const BILLING_INTERVALS = ["monthly", "semiannual"];
export const SEMIANNUAL_MONTHS = 6;

/**
 * What one plan costs on one interval — the single place the pricing UI, the
 * checkout, and the plan-change flow get their numbers, so a price only ever
 * changes in PLANS above.
 *
 * `savingsPct` is ROUNDED TO THE NEAREST WHOLE PERCENT (owner's call, 2026-10-05).
 * The semi-annual totals are round dollar amounts, so the real discount is 16.9%
 * (Light) and 20.1% (Pro). It used to be floored so the badge could never overstate,
 * but a floor printed Light's 16.9% as "16%", which reads as a smaller deal than the
 * one on offer. Rounding overstates by at most half a point, and the full dollar
 * saving is printed beside it, so the reader can check it.
 *
 * Returns null for a plan/interval we don't sell (e.g. free, or a paid plan whose
 * semi-annual Stripe price env isn't set yet).
 */
export function priceOptionFor(planId, interval = "monthly") {
  const plan = PLANS[planId];
  if (!plan || !plan.priceUsd) return null;

  if (interval === "semiannual") {
    if (!plan.semiAnnual) return null;
    const { totalUsd, stripePriceId } = plan.semiAnnual;
    const listUsd = plan.priceUsd * SEMIANNUAL_MONTHS;
    return {
      interval: "semiannual",
      months: SEMIANNUAL_MONTHS,
      stripePriceId,
      chargeUsd: totalUsd, // what Stripe actually bills, every 6 months
      listUsd, // the same 6 months bought monthly — the crossed-out number
      perMonthUsd: totalUsd / SEMIANNUAL_MONTHS,
      savingsUsd: listUsd - totalUsd,
      savingsPct: Math.round(((listUsd - totalUsd) / listUsd) * 100),
    };
  }

  return {
    interval: "monthly",
    months: 1,
    stripePriceId: plan.stripePriceId,
    chargeUsd: plan.priceUsd,
    listUsd: plan.priceUsd,
    perMonthUsd: plan.priceUsd,
    savingsUsd: 0,
    savingsPct: 0,
  };
}

/**
 * How many times the cheapest paid plan's monthly credits `planId` grants —
 * 6,000 against 2,200 puts Pro at 2.7x Light.
 *
 * This is a VOLUME claim, not a value-per-dollar one: Pro is 2.7x the credits at
 * 2x the price, so a dollar goes 1.3x as far, not 2.7x. Both figures are honest;
 * this is the one the card states because both prices are printed in full right
 * beneath it, so the reader is doing the per-dollar comparison themselves.
 *
 * FLOORED to one decimal, like every other price claim here — the badge has to
 * understate the real figure, never round up into one we can't back.
 * Returns null for the base plan itself and for anything unpriced.
 */
export function creditsMultipleVsBase(planId) {
  const base = PLANS[PAID_PLAN_IDS[0]];
  const plan = PLANS[planId];
  if (!plan?.monthlyGrant || !base?.monthlyGrant || planId === base.id) return null;
  return Math.floor((plan.monthlyGrant / base.monthlyGrant) * 10) / 10;
}

/** Label of the plan `creditsMultipleVsBase` compares against, for the copy. */
export const BASE_PLAN_LABEL = PLANS[PAID_PLAN_IDS[0]].label;

/**
 * That multiple as a phrase, for the badge on the featured plan card —
 * "More than double the value" reads where "2.7x" only computes.
 *
 * "Value" here means what the credits are worth at the à-la-carte top-up rate,
 * which is how this site has always used the word (the retired Pro ribbon read
 * "+15,000 credits · $75 value"). Pro's 6,000 credits are $300 at that rate
 * against Light's $110 — so "more than double" is the literal ratio, not a
 * flourish.
 *
 * Every threshold is STRICT (`>`, never `>=`): at exactly 2x the honest word is
 * "double", and "more than double" would be a claim short by a hair. Anything
 * that doesn't clear a named threshold falls back to the bare multiple rather
 * than reaching for the next word up.
 */
export function creditsMultipleLabel(planId) {
  const m = creditsMultipleVsBase(planId);
  if (!m || m <= 1) return null;
  if (m > 3) return "More than triple the value";
  if (m === 3) return "Triple the value";
  if (m > 2) return "More than double the value";
  if (m === 2) return "Double the value";
  return `${m}x the value`;
}

/** The headline "save at least N%" for the interval toggle — the SMALLEST saving
 *  across plans, so the claim holds for whichever plan the user picks. */
export const MIN_SEMIANNUAL_SAVINGS_PCT = Math.min(
  ...PAID_PLAN_IDS.map((id) => priceOptionFor(id, "semiannual")?.savingsPct ?? 0),
);

/**
 * The billing interval a Stripe PRICE OBJECT actually bills on, read from
 * Stripe's own `recurring` fields instead of matched against our env config.
 *
 * This is the AUTHORITATIVE source and every caller should try it first.
 * `intervalForStripePrice` below can only recognise a price whose id is wired
 * into an env var — so an unset or stale STRIPE_PRICE_*_6MO makes it answer
 * `null`, callers fall through to `|| "monthly"`, and a semi-annual subscriber
 * silently gets a SIX MONTH credit cycle: one grant to cover half a year, and a
 * drip cron that skips them as "monthly" forever. That is a real bug we hit.
 * Stripe's own recurring data cannot drift from the thing being charged.
 *
 * Anything longer than one month is treated as semi-annual, which is the only
 * multi-month interval we sell. A one-time price, a missing price, or a
 * day/week cadence returns null so the caller can fall back rather than guess.
 */
export function billingIntervalFromPrice(price) {
  const r = price?.recurring;
  if (!r?.interval) return null;
  const count = r.interval_count || 1;
  const months = r.interval === "year" ? 12 * count : r.interval === "month" ? count : 0;
  if (months <= 0) return null; // day/week — not something we sell
  return months > 1 ? "semiannual" : "monthly";
}

/** Interval a Stripe price id belongs to, or null if it matches no plan.
 *  Config-dependent — prefer `billingIntervalFromPrice` when you have the
 *  price OBJECT, and use this only as a fallback. */
export function intervalForStripePrice(priceId) {
  if (!priceId) return null;
  for (const id of PAID_PLAN_IDS) {
    if (PLANS[id].stripePriceId === priceId) return "monthly";
    if (PLANS[id].semiAnnual?.stripePriceId === priceId) return "semiannual";
  }
  return null;
}

/** Rank of a paid plan (higher = more credits). -1 for free/unknown. Used to tell
 *  an upgrade from a downgrade without hardcoding the pair. */
export const planRank = (planId) => PAID_PLAN_IDS.indexOf(planId);

/** Subscription states that still count as "a paying customer right now".
 *  `canceling` has paid through the period end; `past_due` is mid-retry, not gone. */
export const LIVE_SUB_STATUSES = ["active", "canceling", "past_due"];

/**
 * Whether this account may BUY à-la-carte credits.
 *
 * Subscribers only. Top-ups exist so a subscriber who burns through a month
 * mid-campaign isn't stuck waiting for the reset — they're an expansion lever,
 * not a way in. Sold to free users they cannibalise the thing that funds the
 * product: a $5 top-up nets ~$3.50 after fees and COGS, where a Light
 * subscription nets ~$44 a month, so every free user who trickles instead of
 * subscribing caps their own value at a fraction of it.
 *
 * This gates the PURCHASE only, never the SPEND. Credits already in the rollover
 * pool — referral rewards, testimonial rewards, whatever is left from a lapsed
 * subscription — stay spendable for everyone. Blocking those would be
 * confiscating credits the user earned or paid for.
 */
export function canPurchaseCredits({ plan, subscriptionStatus } = {}) {
  return !!plan && plan !== "free" && LIVE_SUB_STATUSES.includes(subscriptionStatus);
}

/** Resolve a plan config by id (falls back to free for anything unknown). */
export const planById = (planId) => PLANS[planId] || PLANS.free;

/**
 * Map a Stripe price id back to our plan id — the webhook's single source of
 * truth for "which plan is this invoice/subscription for". Matches BOTH intervals,
 * so a semi-annual invoice resolves to the same plan as a monthly one. Returns
 * null when the price matches no configured plan (env not set, or a stale price).
 */
export function planForStripePrice(priceId) {
  if (!priceId) return null;
  for (const id of PAID_PLAN_IDS) {
    const p = PLANS[id];
    if (p.stripePriceId && p.stripePriceId === priceId) return id;
    if (p.semiAnnual?.stripePriceId && p.semiAnnual.stripePriceId === priceId) return id;
  }
  return null;
}

/**
 * End of the credit cycle beginning at `start` — one calendar month later, with
 * the day-of-month CLAMPED to the target month's length.
 *
 * The clamp is the whole point: `setMonth(m + 1)` on Jan 31 rolls over to Mar 3,
 * which would silently hand a semi-annual subscriber an extra cycle every time a
 * short month came around. Jan 31 must land on Feb 28 (or 29).
 */
export function nextCreditCycleEnd(start) {
  const from = start instanceof Date ? start : new Date(start);
  if (Number.isNaN(from.getTime())) return null;
  const day = from.getUTCDate();
  // Day 1 of the following month, then step back to the target day or the last
  // day of that month, whichever comes first.
  const target = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
  const daysInTarget = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, daysInTarget));
  // Preserve the time of day so a cycle never drifts earlier across months.
  target.setUTCHours(from.getUTCHours(), from.getUTCMinutes(), from.getUTCSeconds(), 0);
  return target;
}

/**
 * What one 7-day trial can spend. Granted at signup, lands in the rollover pool.
 *
 * ⚠️ THIS REPLACED TRIAL_GRANT AND IT IS A DIFFERENT IDEA, NOT A RENAME. The old
 * constant was the WHOLE offer: some free credits, no deadline, spend them
 * whenever. From 2026-08-31 the offer is SEVEN DAYS, and this is the fuse behind
 * it, not the promise itself. Two limits now apply and the first one to trip
 * wins — `trial.js` owns the clock, this owns the ceiling.
 *
 * ⚠️ IT WAS DERIVED FROM THE ENTRY PLAN AND THAT STOPPED BEING SAFE ON 2026-09-24.
 * "A trial is worth one month of Light" explained itself and followed a repricing
 * automatically, which was the whole argument for it. But it also meant the trial
 * grant moved whenever the PLAN grant moved, for reasons that have nothing to do
 * with trials: Light went 1,300 -> 3,500 because a live campaign now carries an
 * always-on agent, and that would have tripled what one throwaway signup can spend
 * — from $13 to $35 of COGS — as a silent side effect of a pricing decision.
 *
 * ⚠️ THE TWO NUMBERS ANSWER DIFFERENT QUESTIONS. A plan grant asks "what does a
 * month of real use cost?" A trial grant asks "what is the most we will spend on
 * someone who may never come back, with no card on file?" Those move independently,
 * so they are now two numbers. Keeping them welded made the second one a hostage to
 * the first.
 *
 * 1,500 is sized off measured first weeks, not off a plan. Of seven real accounts,
 * six spent under 310 credits in week one; only the dogfood account (4,989, building
 * the product rather than evaluating it) would reach any sane ceiling. And it clears
 * the thing a trial has to do: at post-fix costs a campaign build is ~280 credits and
 * a week of the agent is 117 (triaged) or 336 (today's daily read), so building one
 * campaign and watching it for the full seven days lands at 400-620 — comfortably
 * inside, with room for the chat around it.
 *
 * ⚠️ WITH NO CARD AT SIGNUP, THIS IS THE ONLY THING BOUNDING A TRIAL. Anyone can
 * start a fresh one with a throwaway address, so "what does one abused trial cost
 * us" is answered here and nowhere else. Measured against real behaviour it binds
 * an abuser and not an evaluator: of seven accounts' first weeks, six spent under
 * 310 credits and only the dogfood account (4,989, building the product rather
 * than evaluating it) would reach this ceiling.
 *
 * The sizing arithmetic the old comment agonised over is now moot — the deadline
 * does the work the grant used to do alone. What matters is only that a genuine
 * evaluation week fits inside it, and at ~12 credits a chat turn, ~10 an image and
 * ~200 a campaign build, it does.
 */
export const TRIAL_GRANT = 1500;

/**
 * Referral rewards — DOUBLE-SIDED, but the two halves are paid on DIFFERENT
 * clocks. Both land in the rollover (purchased) pool, so neither expires.
 *
 *   THE FRIEND who was invited is paid IMMEDIATELY on their first paid invoice.
 *   No hold. It is the thing the invite email promised them in exchange for
 *   subscribing, and a gift you have to wait a month for is not a gift.
 *
 *   THE REFERRER who sent the link is paid REFERRAL_HOLD_DAYS after that same
 *   invoice, and only if it was never refunded. Their half is the one with an
 *   incentive to game, so it is the one that waits.
 *
 * The asymmetry is the whole design. It puts the hold on the side that can abuse
 * it and not on the side being courted, and it means we never take credits back
 * out of an account: an unearned reward is simply never granted. Reversing
 * credits a user has already spent costs more in trust and support than the
 * $5 of COGS it recovers, which is why consumer credit programs prevent rather
 * than claw back. There is deliberately NO clawback path.
 *
 * ANY PAID PLAN, not just Pro. The payout has always been plan-agnostic (it
 * hangs off `recordSubscriptionInvoice`, which fires for Light too) while the
 * copy said "Pro" — so the copy was the thing that was wrong, and it now says
 * "a plan" everywhere. Never reintroduce a Pro-only claim without also gating
 * the payout on the plan.
 *
 * Total exposure per converted referral is 10,000 credits ($10 of COGS at the
 * peg) against a $59 first month at the cheapest paid plan, and only 5,000 of
 * that is reachable before the refund window closes.
 */
export const REFERRAL_REWARD = 500; // to the referrer, after the hold
export const REFERRAL_FRIEND_REWARD = 500; // to the friend, on payment

/**
 * How long the referrer's half is held after the friend's first paid invoice.
 * 30 days comfortably covers the window in which a voluntary refund actually
 * lands, so the hold does the work a clawback would have, without ever
 * subtracting from a balance the user can already see.
 */
export const REFERRAL_HOLD_DAYS = 30;

/**
 * What to do with a referrer's held half, given the friend's qualifying payment.
 *
 *   "unknown"  no payment behind a qualifying referral — the writes are out of
 *              step. Reported, never paid on.
 *   "void"     the payment didn't stand. ANY non-`paid` status counts, partial
 *              refunds included: we pay on an invoice that held, not one that
 *              mostly held.
 *   "hold"     still inside the window.
 *   "release"  clean and matured.
 *
 * Pure, so the rule can be tested without a database. The boundary is
 * INCLUSIVE — at exactly REFERRAL_HOLD_DAYS the hold is served, and a rule that
 * reads "30 days" should pay on day 30 rather than day 31.
 */
export function referralHoldOutcome(payment, now = Date.now()) {
  if (!payment?.created_at) return "unknown";
  if (payment.status !== "paid") return "void";
  const elapsed = now - new Date(payment.created_at).getTime();
  if (!Number.isFinite(elapsed)) return "unknown";
  return elapsed >= REFERRAL_HOLD_DAYS * 86400000 ? "release" : "hold";
}

/**
 * One-time reward for leaving an in-app testimonial about Blot. Lands in the
 * rollover (purchased) pool, so it never expires. Granted at ANY rating —
 * conditioning it on a positive review is the line that turns an incentivized
 * review from legal into an FTC problem, so the grant must never read `rating`.
 *
 * Paid once per user, ever (testimonials.user_id is UNIQUE), which caps total
 * exposure at this amount per account.
 */
export const TESTIMONIAL_REWARD = 25;

/**
 * Pay-as-you-go top-ups — a flexible dollar amount at a flat rate, priced ABOVE
 * the subscription's effective $0.0033/credit so subscribing stays the better
 * deal. The $5 minimum keeps Stripe's flat $0.30 per-charge fee from eating the
 * top-up. No fixed Stripe products — the checkout builds the price from the
 * amount, so credits scale with whatever the user pays.
 */
export const TOPUP_PER_CREDIT_USD = 0.05; // retail: 1 credit = 5 cents (5x the $0.01 COGS peg)
export const TOPUP_MIN_USD = 5;
export const TOPUP_MAX_USD = 500; // sanity cap against typos
export const TOPUP_PRESETS_USD = [5, 20, 50]; // quick-pick buttons

/** Credits a given top-up dollar amount buys. */
export const creditsForTopupUsd = (usd) => Math.round((Number(usd) || 0) / TOPUP_PER_CREDIT_USD);

// ── LLM cost (per 1M tokens, USD) ────────────────────────────────────
// Used to cost a chat / LLM turn from its actual token usage, then convert to
// credits. Verified list prices (2026). Thinking/reasoning tokens bill as output.
//
// KEYED BY MODEL-REGISTRY KEY (modelRegistry.js MODELS), NOT the SDK model id —
// every caller (debitLLM, router metering) passes the registry key (e.g.
// "claude-opus"), so the keys here must match those exactly. A previous version
// keyed this by SDK id ("claude-sonnet-4-6"), which silently never matched and
// billed every model at the Sonnet default — most damagingly under-charging Opus.

export const LLM_PRICES = {
  "claude-sonnet": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-opus": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-haiku": { input: 1, output: 5, cacheRead: 0.1 },
  // Sonnet 5.5: https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-10-11).
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.1 },
  "gpt-5.2": { input: 1.75, output: 14 },
  "o4-mini": { input: 1.1, output: 4.4 },
  // Google bills cached input at 10% of standard input on every Gemini 2.5+ model
  // (a 90% discount), and IMPLICIT caching is on by default — we never configure
  // a cache, yet Gemini still reports `cachedContentTokenCount`, which is why we
  // were overcharging here. $0.15 is stated directly on the pricing page for
  // 3.5 Flash; flash-lite applies the same documented 10% to its input price.
  // https://ai.google.dev/gemini-api/docs/pricing
  // NOTE: the per-hour cache STORAGE fee applies to explicit caches only. We
  // create none, so there is nothing to add for it.
  "gemini-3.5-flash": { input: 1.5, output: 9, cacheRead: 0.15 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.025 },
  // Retired from MODELS (2.5 line shuts down 2026-10-16) but kept priced: an
  // unknown key falls back to DEFAULT_LLM_PRICE (Sonnet, $3/$15), which would
  // silently overcharge any in-flight or replayed usage by up to 10x.
  "gemini-2.5-pro": { input: 1.25, output: 10 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
};
const DEFAULT_LLM_PRICE = LLM_PRICES["claude-sonnet"];

/**
 * Anthropic charges a premium to WRITE a prompt-cache entry and a deep discount to
 * read one back (the `cacheRead` prices above). Writing is still worth it: one
 * write pays for itself after a single read, and a long conversation reads the
 * same prefix on every turn.
 *
 * THE WRITE PREMIUM DEPENDS ON THE TTL WE ASK FOR, so this cannot be one constant:
 *   5m → 1.25x input
 *   1h → 2.00x input
 *
 * ⚠️ THE TTL LIVES HERE, IN THE PRICING FILE, AND chatStreamUnified IMPORTS IT.
 * That direction is deliberate and load-bearing. The provider reports cache
 * creation as ONE number (`cache_creation_input_tokens`) with no TTL attached —
 * @ai-sdk/anthropic does not surface Anthropic's per-TTL split — so nothing in the
 * usage payload can tell us which rate we were charged. If the request said "1h"
 * while this file still said 1.25x, every chat turn would bill 37.5% under what we
 * actually pay on the single largest line of the bill, silently and forever. One
 * constant, imported by the code that sends it, is the only shape where the price
 * cannot drift from the request.
 *
 * ⚠️ THIS WAS "1h" AND MOVED TO "5m" ON 2026-09-24, ON THE DISTRIBUTION THE 1h
 * CHOICE NEVER HAD. The 1h note argued that at 5m "a user who paused to look at their
 * site came back to a full-price rewrite of the entire prefix". That pause is real but
 * it is rare, and nobody had counted it. Measured over 734 consecutive turn gaps in
 * September:
 *
 *   under 5m      95.5% overall  ·  98.2% for real users (median 35s, p90 152s)
 *   5m to 1h       4.1%
 *   over 1h        0.4%
 *
 * So 1h paid a 60% write premium on EVERY turn to protect about one turn in fifty.
 * In prefix-equivalent tokens, using the real September mix (17.3M written, 64.8M
 * read):
 *
 *   hit at 1h      0.1·P + 2.00·D
 *   hit at 5m      0.1·P + 1.25·D
 *   miss at 5m     1.25·(P+D)          — bounded, and it happens 1.8% of the time
 *
 * Expected cost at 5m is ~35% below 1h on chat input. The miss case is the one worth
 * noticing: it is not a catastrophe, it is one cheap rewrite.
 *
 * ⚠️ RE-MEASURE BEFORE MOVING IT BACK. The query is the gap between consecutive
 * credit_ledger chat rows grouped by metadata->>'conversationId'. If real owners turn out
 * to think for longer than the people measured here, the 5m/1h line is exactly where
 * that shows up.
 */
export const PROMPT_CACHE_TTL = "5m";

const CACHE_WRITE_MULTIPLIER_BY_TTL = { "5m": 1.25, "1h": 2 };

/** Write premium for a TTL. An unrecognised TTL bills at the DEAREST rate we know:
 *  same rule as the unpriced-slug fallbacks above, and for the same reason — an
 *  overcharge is visible and refundable, an undercharge is silent and permanent. */
export const cacheWriteMultiplier = (ttl = PROMPT_CACHE_TTL) =>
  CACHE_WRITE_MULTIPLIER_BY_TTL[ttl] ?? Math.max(...Object.values(CACHE_WRITE_MULTIPLIER_BY_TTL));

/**
 * Real dollar cost of one LLM call from its token usage.
 *
 * Prices the three input buckets separately. `inputTokens` from the SDK is the
 * TOTAL (cache reads and writes included), so the fresh-input portion is what's
 * left after both cache buckets come out. Billing the total at the full input
 * rate is a large overcharge on multi-turn chats, where most of the prompt is a
 * cache hit costing a tenth of fresh input.
 *
 * A model with no `cacheRead` price (OpenAI/Google entries — we have not verified
 * their cached-input rates) rates cache reads at full input price. That is the
 * conservative direction for correctness but it OVERCHARGES the user, so add real
 * cacheRead prices when verified rather than leaving the fallback in place.
 */
export function costUsdForLLM(model, usage = {}) {
  // Prefer the provider's own figure when we have one (OpenRouter reports it;
  // Anthropic and Google do not). It is the real charge, already inclusive of
  // cache discounts and any price change our table has not caught up with —
  // there is nothing to gain by re-deriving it from tokens.
  const reported = normalizeUsage(usage).reportedCostUsd;
  if (reported > 0) return reported;

  let p = LLM_PRICES[model];
  if (!p) {
    // Unknown registry key → Sonnet fallback. Could over- OR undercharge
    // depending on the real model. Log it; the fix is a LLM_PRICES entry.
    console.warn(
      `[creditConfig] UNPRICED LLM model "${model}" — billing at Sonnet default ($${DEFAULT_LLM_PRICE.input}/$${DEFAULT_LLM_PRICE.output} per 1M). Add it to LLM_PRICES.`,
    );
    p = DEFAULT_LLM_PRICE;
  }
  const u = normalizeUsage(usage);
  const cacheReadPrice = p.cacheRead ?? p.input;
  const freshInput = Math.max(0, u.inputTokens - u.cacheReadTokens - u.cacheWriteTokens);

  const inputUsd =
    freshInput * p.input
    + u.cacheReadTokens * cacheReadPrice
    + u.cacheWriteTokens * p.input * cacheWriteMultiplier();

  return (inputUsd + u.outputTokens * p.output) / 1_000_000;
}

/** Credits for one LLM/chat turn. */
export const creditsForLLM = (model, usage, opts) => usdToCredits(costUsdForLLM(model, usage), opts);

// ── Image / video cost (USD per generation) ──────────────────────────
// Keyed by Fal model slug (see src/services/fal/models.js). Verified 2026 prices.

export const GEN_COSTS_USD = {
  // image
  "fal-ai/nano-banana-pro/edit": 0.15,
  "fal-ai/nano-banana-pro": 0.15,
  "fal-ai/nano-banana/edit": 0.04,
  "fal-ai/nano-banana": 0.04,
  "fal-ai/bytedance/seedream/v4/edit": 0.03,
  "fal-ai/flux-pro/kontext/max/multi": 0.08,
  "fal-ai/birefnet": 0.002,
  "fal-ai/clarity-upscaler": 0.03,
  "fal-ai/flux-pro/v1/fill": 0.05,
  "fal-ai/sam2/image": 0.002,
  // video (≈5s reel)
  "bytedance/seedance-2.0/image-to-video": 1.52,
  "fal-ai/kling-video/v3/standard/image-to-video": 0.84,
  "fal-ai/veo3.1/image-to-video": 2.0,
  // Reference-to-video: the product goes in as a tracked reference and the scene is
  // generated around it. $0.112/s on Fal's own pricing page — $0.56 at 5s, $1.12 at 10s.
  "fal-ai/kling-video/o1/reference-to-video": 0.56,
};
/**
 * Video is billed by LENGTH, not per clip — all three providers price per second
 * (Seedance per token, where token count scales with duration × resolution²).
 * GEN_COSTS_USD above holds the price of the BASELINE clip; this scales it to
 * what was actually requested.
 *
 * Without this, a 10-second reel costs us roughly double a 5-second one and bills
 * exactly the same. The composer offers 5s and 10s, so that gap is reachable in
 * one click, and 1080p (env-switchable via REEL_SEEDANCE_RESOLUTION) doubles
 * Seedance again on top.
 *
 * `baselineSec` is the clip length the GEN_COSTS_USD price was verified at. Veo's
 * shortest option is 6s, so its price is a 6s price, not a 5s one.
 */
export const GEN_COST_SCALING = {
  "bytedance/seedance-2.0/image-to-video": {
    baselineSec: 5,
    resolutionFactor: { "480p": 0.5, "720p": 1, "1080p": 2 },
  },
  "fal-ai/kling-video/v3/standard/image-to-video": { baselineSec: 5 },
  "fal-ai/veo3.1/image-to-video": { baselineSec: 6 },
  // Linear in seconds and NOT tiered by resolution: Fal quotes one per-second rate for
  // this endpoint, so 10s is exactly twice 5s.
  "fal-ai/kling-video/o1/reference-to-video": { baselineSec: 5 },
};

/**
 * Fallback when a slug carries no price. Split by op because one global default
 * is a trap: an env-overridden or newly-tiered VIDEO slug billing the image
 * default would undercharge by ~40x. Guess HIGH for video — an overcharge on an
 * unknown slug is visible and refundable, an undercharge is silent.
 */
/**
 * ⚠️ DERIVED, not a number someone picked. An unpriced IMAGE slug is reachable today:
 * NANOBANANA_EDIT_SLUG is built from IMAGE_NANOBANANA_TIER, so flipping that env to "2"
 * produces "fal-ai/nano-banana-2/edit", which has no entry above — the exact trap
 * costUsdForGeneration's own comment describes. A flat $0.05 default is BELOW the $0.15 we
 * pay for the pro tier, so that flip would quietly undercharge every image edit.
 *
 * Taking the most expensive image we know about means an unknown image slug guesses HIGH,
 * matching the rule already applied to video: an overcharge is visible and refundable, an
 * undercharge is silent and permanent. Deriving it means adding a pricier model raises the
 * floor automatically instead of leaving a stale constant behind.
 */
const DEFAULT_GEN_COST = Math.max(
  ...Object.entries(GEN_COSTS_USD)
    .filter(([slug]) => !GEN_COST_SCALING[slug]) // images: the ones not billed per second
    .map(([, usd]) => usd),
);
const DEFAULT_GEN_COST_BY_OP = { reel: 2.0, video: 2.0 };
/**
 * ⚠️ AND A PATTERN, BECAUSE AN EXACT-MATCH MAP LEAKED REAL MONEY.
 *
 * The map above is keyed on exact op names, so `reference_reel` — added with the
 * reference-to-video path — matched neither "reel" nor "video" and fell through to the
 * $0.05 IMAGE default. Every campaign video generated through it was sold for about a tenth
 * of the $0.56 it cost us, silently, with a warning line nobody was reading.
 *
 * Any op whose name says video bills the video default now, so the next op added cannot
 * repeat it. Guessing HIGH is deliberate: an overcharge on an unknown slug is visible and
 * refundable, an undercharge is invisible and permanent.
 */
const VIDEO_OP_PATTERN = /reel|video|clip|motion|lipsync|avatar/i;

/**
 * Real dollar cost of one image/video generation by Fal slug.
 *
 * An unpriced slug falls back to DEFAULT_GEN_COST, but that is a silent
 * mispricing trap: a `*_MODEL_*` env override or a bumped model tier (e.g.
 * IMAGE_NANOBANANA_TIER=2 → "fal-ai/nano-banana-2/edit") produces a slug that
 * isn't a key here, so a $2.00 Veo clip would bill the $0.05 default — a ~40x
 * undercharge. We log LOUDLY rather than throw: throwing would block the user's
 * generation, so we ship the generation and surface the pricing gap to us. Fix
 * = add the slug to GEN_COSTS_USD.
 */
export const costUsdForGeneration = (slug, params = {}) => {
  const priced = GEN_COSTS_USD[slug];
  if (priced == null) {
    const op = String(params.op || "");
    const fallback = DEFAULT_GEN_COST_BY_OP[op]
      ?? (VIDEO_OP_PATTERN.test(op) ? DEFAULT_GEN_COST_BY_OP.video : DEFAULT_GEN_COST);
    console.warn(
      `[creditConfig] UNPRICED generation slug "${slug}" (op=${params.op || "?"}) — billing $${fallback}. ` +
        `Add it to GEN_COSTS_USD.`,
    );
    return fallback;
  }

  const scaling = GEN_COST_SCALING[slug];
  if (!scaling) return priced; // images bill per generation, not per second

  let cost = priced;
  const sec = Number(params.durationSec);
  if (Number.isFinite(sec) && sec > 0) cost *= sec / scaling.baselineSec;
  const resFactor = scaling.resolutionFactor?.[params.resolution];
  if (resFactor) cost *= resFactor;
  return cost;
};

/**
 * Credits for one image/video generation.
 * `params` ({ durationSec, resolution, op }) comes from the ACTUAL Fal payload,
 * so the charge tracks what we were really billed for.
 */
export const creditsForGeneration = (slug, params) => usdToCredits(costUsdForGeneration(slug, params));

// ── Web scraping cost (USD per page fetched) ─────────────────────────
/**
 * Firecrawl is the THIRD provider that bills us, and until now it was the only
 * one nothing here priced. Every landing-page read fetches TWO pages (phone and
 * desktop, see landingPage.js), so an unmetered read was two free page fetches.
 *
 * Firecrawl bills 1 credit per page on scrape/crawl/map/monitor. Screenshots —
 * including fullPage, which is what we ask for — are NOT on their surcharge list
 * (JSON mode, enhanced proxy, and PII redaction each add 4; stealth is 5/page).
 * We use none of those, so every fetch we make is the flat 1 credit.
 *
 * $0.001 prices that credit at the Standard plan's MONTHLY rate (100,000 credits
 * for ~$99), not the cheaper annual one. Deliberate: the annual rate is $0.00083,
 * and pricing our COGS off a discount we might not be on is how a table quietly
 * understates a bill. Being 20% high here costs a user 1 credit per page.
 *
 * If we ever turn on stealth for a bot-protected page, that page costs 5x this
 * and needs its own entry — it will NOT be caught automatically.
 */
export const SCRAPE_COST_USD = 0.001;

/** What the ledger's `model` column holds for a scrape, so COGS can group by
 *  provider. Namespaced because billingProviderFor reads this prefix. */
export const SCRAPE_MODEL_SLUG = "firecrawl/scrape";

/** Credits for fetching `pages` pages. One page is 1 credit at the peg. */
export const creditsForScrape = (pages = 1, opts) => usdToCredits(SCRAPE_COST_USD * pages, opts);

// ── Web search cost (USD per Tavily search) ──────────────────────────
/**
 * Tavily is the FOURTH provider that bills us, and the second one (after
 * Firecrawl) that bills per CALL rather than per token — so, like scrapes, none
 * of the LLM or Fal pricing above ever matched it and every search ran free.
 *
 * Tavily bills in its own API credits: 1 for a basic search, 2 for an advanced
 * one. All three of our call sites pass searchDepth "advanced", so the realistic
 * charge is 2 credits a search, but the depth is a parameter here rather than a
 * constant — a call site that drops to basic should bill half, not the same.
 *
 * $0.008 is the PAY-AS-YOU-GO rate, the most expensive credit Tavily sells. The
 * monthly plans run cheaper ($0.0075 on Project down to $0.0050 on Growth), and
 * the first 1,000 credits a month are free. Pricing COGS at the discount tiers
 * would be the same mistake the Firecrawl note above avoids: it understates the
 * bill the moment we are not on that plan. Being high here costs a user a few
 * credits per search and never costs us margin.
 *
 * NOTE the two meanings of "credit" in this block. Tavily credits are the
 * provider's billing unit; Blot credits are ours, pegged at $0.001. The
 * `tavilyCreditsFor` helper returns the former, `creditsForWebSearch` the latter.
 */
export const TAVILY_USD_PER_CREDIT = 0.008;

/** Tavily's own price list, in Tavily credits per search, keyed by searchDepth. */
export const TAVILY_CREDITS_PER_SEARCH = { basic: 1, advanced: 2 };

/** What the ledger's `model` column holds for a web search. Namespaced because
 *  billingProviderFor reads this prefix — see the ordering trap noted there. */
export const WEB_SEARCH_MODEL_SLUG = "tavily/search";

/** Tavily credits `searches` searches cost at `depth`. Unknown depth bills as
 *  advanced: guessing the EXPENSIVE side is the safe direction on an unknown. */
export const tavilyCreditsFor = (searches = 1, depth = "advanced") =>
  (TAVILY_CREDITS_PER_SEARCH[depth] ?? TAVILY_CREDITS_PER_SEARCH.advanced) * searches;

/** Real dollar cost of `searches` searches at `depth`. */
export const costUsdForWebSearch = (searches = 1, depth = "advanced") =>
  tavilyCreditsFor(searches, depth) * TAVILY_USD_PER_CREDIT;

/** Blot credits for `searches` searches. One advanced search is $0.016 = 16 credits. */
export const creditsForWebSearch = (searches = 1, depth = "advanced") =>
  usdToCredits(costUsdForWebSearch(searches, depth));
