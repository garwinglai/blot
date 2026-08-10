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
 */

import { getStripe } from "@/services/stripe";
import { intervalForStripePrice, priceOptionFor } from "@/lib/billing/creditConfig";
import { describeEnrollment, isForceEnrolled } from "@/lib/billing/challengeEnrollment";
import { summarizeChallengeProgress } from "@/lib/billing/challengeProgress";
import { resolveCloseRate } from "@/lib/billing/challengeCloseRate";

export const NOT_ENROLLED = {
  enrolled: false,
  startedAt: null,
  endsAt: null,
  daysLeft: 0,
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
  const enrollment = describeEnrollment({
    interval,
    subscriptionStartedAt: startedAt,
    accountCreatedAt,
    force: forced,
  });
  if (!enrollment.enrolled) return NOT_ENROLLED;

  const since = enrollment.startedAt;
  // Everything below is REAL for a forced account: its own campaigns, its own
  // spend, its own returns. Only the target is notional, priced off the plan the
  // account is actually on as if that plan had been bought for a term.
  const option = priceOptionFor(plan, "semiannual");
  const subscriptionUsd = option?.chargeUsd || 0;

  const settled = (extra) => ({
    enrolled: true,
    startedAt: enrollment.startedAt,
    endsAt: enrollment.endsAt,
    daysLeft: enrollment.daysLeft,
    ...extra,
  });

  // ── Scope: campaigns BLOT built ────────────────────────────────────────────
  // campaign_plans is only ever written by Blot, so a row with a meta_campaign_id
  // is a campaign Blot built AND pushed live. Plans that never launched aren't
  // campaigns, and campaigns the user already had on Meta aren't Blot's.
  const { data: plans } = await supabase
    .from("campaign_plans")
    .select("meta_campaign_id, meta_campaign_ids")
    .eq("user_id", userId)
    .not("meta_campaign_id", "is", null);

  const blotCampaignIds = [
    ...new Set(
      (plans || [])
        .flatMap((row) => [
          row.meta_campaign_id,
          ...(Array.isArray(row.meta_campaign_ids) ? row.meta_campaign_ids : []),
        ])
        .filter(Boolean)
    ),
  ];

  if (!blotCampaignIds.length) {
    return settled({ ...summarizeChallengeProgress({ subscriptionUsd }), valuation: null });
  }

  // ── Metrics ───────────────────────────────────────────────────────────────
  // entity_type MATTERS. syncMetaMetrics writes a row per day at THREE levels —
  // campaign, adset, and ad — all describing the same money. Summing without
  // this filter counts every dollar and every sale about three times over.
  //
  // A row with zero spend is a day the ads didn't run, which is the distinction
  // the terms draw between 120 days actually running and 120 on the calendar.
  const { data: daily } = await supabase
    .from("campaign_metrics_daily")
    .select("date, campaign_id, spend_cents, conversion_value_cents, conversions")
    .eq("user_id", userId)
    .eq("entity_type", "campaign")
    .in("campaign_id", blotCampaignIds)
    .gte("date", since.slice(0, 10))
    .gt("spend_cents", 0);

  const rows = daily || [];
  const total = (key) => rows.reduce((sum, row) => sum + (row[key] || 0), 0);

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
