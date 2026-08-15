/**
 * One user's challenge standing: are they in it, how far along are the rules,
 * and how much have their ads made back.
 *
 * Lives here rather than in the route because TWO surfaces need the same answer
 * — the user's own tracker and the admin table — and they must never disagree.
 * A second implementation for admin is how one screen starts saying a refund is
 * owed while the other says it isn't.
 *
 * Everything counted is scoped to the term and to campaigns Blot built, which
 * is what the published rules say. Campaigns already live on Meta before Blot
 * are outside the challenge entirely.
 *
 * ⚠️ ORDER MATTERS. The term starts on the first day a Blot campaign spent, so
 * the campaigns have to be read BEFORE enrollment can be described — the
 * opposite of the old six-month version, which knew its term from Stripe alone.
 */

import { getStripe } from "@/services/stripe";
import { intervalForStripePrice, priceOptionFor } from "@/lib/billing/creditConfig";
import { describeEnrollment, isForceEnrolled } from "@/lib/billing/challengeEnrollment";
import { summarizeChallengeProgress } from "@/lib/billing/challengeProgress";
import { resolveCloseRate } from "@/lib/billing/challengeCloseRate";

export const NOT_ENROLLED = {
  enrolled: false,
  pending: false,
  ended: false,
  startedAt: null,
  endsAt: null,
  daysLeft: 0,
  launchBy: null,
  rules: [],
  result: null,
  rulesMet: 0,
  valuation: null,
};

/** Read the term's start and billing interval off the live subscription. */
async function readSubscription(stripeSubscriptionId) {
  try {
    const stripe = getStripe();
    const sub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
    const item = sub?.items?.data?.[0];
    return {
      interval: intervalForStripePrice(item?.price?.id) || sub?.metadata?.interval || null,
      startedAt: sub?.start_date ? new Date(sub.start_date * 1000).toISOString() : null,
    };
  } catch {
    return { interval: null, startedAt: null };
  }
}

/**
 * @param {object} args
 *   supabase      — admin or user-scoped client; admin when sweeping every user
 *   allowResearch — whether a missing close rate may trigger a paid web search.
 *                   FALSE for the admin sweep: one page load would otherwise fan
 *                   out a research call per user.
 */
export async function computeChallengeProgress({
  supabase,
  userId,
  accountCreatedAt,
  plan,
  stripeSubscriptionId,
  allowResearch = false,
}) {
  // A forced account is still allowed to have no subscription at all — that's the
  // case the early return exists for, and skipping it is the point of the switch.
  const forced = isForceEnrolled(userId);
  if (!stripeSubscriptionId && !forced) return NOT_ENROLLED;

  const { interval, startedAt } = stripeSubscriptionId
    ? await readSubscription(stripeSubscriptionId)
    : { interval: null, startedAt: null };

  // Everything below is REAL for a forced account: its own campaigns, its own
  // spend, its own returns. Only the target is notional, priced off the plan the
  // account is actually on as if that plan had been bought for a term.
  const option = priceOptionFor(plan, "semiannual");
  const subscriptionUsd = option?.chargeUsd || 0;

  // ── Scope: campaigns BLOT built ────────────────────────────────────────────
  // ⚠️ THIS READS `campaigns`, NOT `campaign_plans`. It used to select
  // `meta_campaign_id, meta_campaign_ids` off campaign_plans — columns that have
  // never existed there (it has `campaign_id` and `campaign_entity_ids`).
  // Postgres rejected the query, the error was destructured away, `plans` came
  // back null, and every account looked like it had zero campaigns. Nobody could
  // start a term, and nothing said why.
  //
  // `source` is the Blot-vs-imported flag, and it's the honest version of the
  // published rule: an account can hold dozens of `imported` campaigns that were
  // already live on Meta before Blot, and the terms exclude every one of them.
  // A meta_campaign_id means it actually reached Meta; a plan that never pushed
  // isn't a campaign.
  const { data: campaigns, error: campaignsError } = await supabase
    .from("campaigns")
    .select("meta_campaign_id")
    .eq("user_id", userId)
    .eq("source", "blot")
    .not("meta_campaign_id", "is", null);

  // Loud, because the silent version of this cost the feature. "No campaigns"
  // and "the query failed" produce identical progress, so the only way to tell
  // them apart is to say so here.
  if (campaignsError) {
    console.error("[challenge] campaign lookup failed:", campaignsError.message);
  }

  const blotCampaignIds = [
    ...new Set((campaigns || []).map((row) => row.meta_campaign_id).filter(Boolean)),
  ];

  // ── Metrics ───────────────────────────────────────────────────────────────
  // entity_type MATTERS. syncMetaMetrics writes a row per day at THREE levels —
  // campaign, adset, and ad — all describing the same money. Summing without
  // this filter counts every dollar and every sale about three times over.
  //
  // A row with zero spend is a day the ads didn't run, which is the distinction
  // the terms draw between 60 days actually running and 60 on the calendar. It's
  // also what decides the term START: the first day money moved, not the day the
  // plan was pushed.
  //
  // Floored at the subscription so a campaign that ran before they ever paid
  // can't start a term retroactively.
  const floor = startedAt || accountCreatedAt;
  const { data: daily } = blotCampaignIds.length
    ? await supabase
        .from("campaign_metrics_daily")
        .select("date, campaign_id, spend_cents, conversion_value_cents, conversions")
        .eq("user_id", userId)
        .eq("entity_type", "campaign")
        .in("campaign_id", blotCampaignIds)
        .gte("date", String(floor).slice(0, 10))
        .gt("spend_cents", 0)
    : { data: [] };

  const spentDays = (daily || []).map((row) => row.date).sort();
  // Midnight UTC on the first day that spent. A term boundary has to be a real
  // instant, and the metrics table only stores the day.
  const firstCampaignAt = spentDays.length ? `${spentDays[0]}T00:00:00.000Z` : null;

  const enrollment = describeEnrollment({
    interval,
    subscriptionStartedAt: startedAt,
    firstCampaignAt,
    accountCreatedAt,
    force: forced,
  });

  const settled = (extra) => ({
    enrolled: enrollment.enrolled,
    pending: false,
    ended: enrollment.ended,
    startedAt: enrollment.startedAt,
    endsAt: enrollment.endsAt,
    daysLeft: enrollment.daysLeft,
    launchBy: enrollment.launchBy,
    ...extra,
  });

  // Paid, qualified, nothing live yet. Not a term — but telling someone who just
  // subscribed that they aren't in the challenge would be wrong, so this carries
  // the deadline they need to hit instead of an empty progress bar.
  if (enrollment.pending) {
    return { ...NOT_ENROLLED, pending: true, launchBy: enrollment.launchBy };
  }
  // ⚠️ `ended` terms fall THROUGH to the full computation on purpose. Bailing
  // here is what made a finished term indistinguishable from never having had
  // one: the user was told they weren't in the challenge on the very day they
  // were supposed to claim, and admin's "Refund owed" could never fire because
  // no row with a closed term ever reached it.
  if (!enrollment.enrolled && !enrollment.ended) return NOT_ENROLLED;

  // Only what happened INSIDE the term counts. The query above deliberately
  // reaches back to the subscription to find the start day, so days after the
  // term closed have to come back out.
  const endDay = enrollment.endsAt.slice(0, 10);
  const rows = (daily || []).filter((row) => row.date <= endDay);
  const total = (key) => rows.reduce((sum, row) => sum + (row[key] || 0), 0);

  if (!rows.length) {
    return settled({ ...summarizeChallengeProgress({ subscriptionUsd }), valuation: null });
  }

  const revenueCents = total("conversion_value_cents");
  let madeBackUsd = revenueCents / 100;
  let valuation = { method: "reported_sales" };

  if (!revenueCents) {
    // No reported sale value: leads, signups, traffic. The conversion happened
    // but the money is off-platform, so it has to be valued.
    const [{ data: econ }, { data: profile }] = await Promise.all([
      supabase
        .from("business_economics")
        .select("aov_cents, aov_cents_override")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("business_profiles")
        .select("industry")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const perConversionCents = econ?.aov_cents_override || econ?.aov_cents || 0;
    // `conversions` is purchases + leads (see transformMetrics), so it's the
    // count of result events whatever the objective was.
    const conversions = total("conversions");
    const rate = await resolveCloseRate({
      supabase,
      userId,
      industry: profile?.industry,
      aovCents: perConversionCents,
      objective: "leads",
      allowResearch,
    });

    // A rate always exists now. The only thing that can still zero this out is a
    // missing price, which is the one input nothing can stand in for.
    const usable = rate.ratePct > 0 && perConversionCents > 0;
    madeBackUsd = usable ? (conversions * perConversionCents * (rate.ratePct / 100)) / 100 : 0;

    valuation = {
      method: "estimated",
      status: usable ? "ok" : "needs_pricing",
      conversions,
      perConversionUsd: perConversionCents / 100,
      ratePct: rate.ratePct,
      rateSource: rate.status,
      sources: rate.sources || [],
    };
  }

  return settled({
    ...summarizeChallengeProgress({
      // Rule 1 counts campaigns that actually RAN in the term — the same set
      // whose results are counted, so the tracker can't credit results to a
      // campaign it doesn't also credit as built.
      campaignsBuilt: new Set(rows.map((row) => row.campaign_id)).size,
      activeDays: new Set(rows.map((row) => row.date)).size,
      spendUsd: total("spend_cents") / 100,
      madeBackUsd,
      subscriptionUsd,
    }),
    valuation,
  });
}
