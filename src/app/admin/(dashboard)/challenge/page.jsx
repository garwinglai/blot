import { createAdminClient } from "@/services/database/admin";
import { computeChallengeProgress } from "@/lib/billing/challengeReport";
import ChallengeDashboard from "@/components/features/admin/ChallengeDashboard/ChallengeDashboard";

export const metadata = { title: "Challenge | Admin | Blot" };
export const dynamic = "force-dynamic";

/**
 * Who is in the money-back challenge and where they stand.
 *
 * Enrollment isn't a column, so it can't be queried — it's derived from the
 * subscription's interval and start date against the account's offer window.
 * That means the only way to build this list is to compute every paid account's
 * standing and keep the ones that come back enrolled.
 *
 * Same computeChallengeProgress the user's own tracker calls, deliberately: if
 * this page and their tracker ever disagreed about whether a refund was owed,
 * the disagreement would surface in a support conversation about money.
 */
export default async function ChallengePage() {
  const admin = createAdminClient();

  // Only accounts that have ever had a subscription can be enrolled. No
  // subscription id means no term to measure.
  const { data: paid } = await admin
    .from("user_credits")
    .select("user_id, plan, subscription_status, stripe_subscription_id")
    .not("stripe_subscription_id", "is", null);

  const rows = [];
  for (const account of paid || []) {
    // The auth record is the only source for the signup date, and the offer
    // window is measured from it. Email is what we'd actually refund against.
    let email = "—";
    let accountCreatedAt = null;
    try {
      const { data } = await admin.auth.admin.getUserById(account.user_id);
      email = data?.user?.email || "—";
      accountCreatedAt = data?.user?.created_at || null;
    } catch {
      // Deleted account: no created_at means no offer window, so it can't be
      // enrolled and drops out below.
    }

    const progress = await computeChallengeProgress({
      supabase: admin,
      userId: account.user_id,
      accountCreatedAt,
      plan: account.plan,
      stripeSubscriptionId: account.stripe_subscription_id,
      // Never research from here. This page sweeps every subscriber, so a paid
      // web-search call per user would fan out across the whole list on a single
      // page load. Cached rates and the published fallback are enough for a
      // standings table; the user's own tracker is what triggers research.
      allowResearch: false,
    });

    if (!progress.enrolled) continue;
    rows.push({ userId: account.user_id, email, status: account.subscription_status, ...progress });
  }

  return <ChallengeDashboard rows={rows} />;
}
