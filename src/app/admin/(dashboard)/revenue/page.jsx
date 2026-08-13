import { createAdminClient } from "@/services/database/admin";
import { fetchAll } from "@/services/database/fetchAll";
import { COGS_LEDGER_REASONS } from "@/lib/billing/creditConfig";
import RevenueDashboard from "@/components/features/admin/RevenueDashboard/RevenueDashboard";

export const metadata = { title: "Revenue | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function RevenuePage() {
  const admin = createAdminClient();
  // fetchAll, not a plain select: these are SUMMED, and a plain select stops at
  // the PostgREST row cap without saying so, which quietly understates AI cost.
  const [payments, debits, credits, profiles, businesses] = await Promise.all([
    fetchAll(admin, "payments", "user_id, amount_usd, refunded_usd"),
    // `comp` alongside `debit`: comped work (onboarding) is free to the USER but
    // still costs US, so it is AI cost. See COGS_LEDGER_REASONS.
    fetchAll(admin, "credit_ledger", "user_id, est_cost_usd", (q) => q.in("reason", COGS_LEDGER_REASONS)),
    fetchAll(admin, "user_credits", "user_id, plan, balance, subscription_balance"),
    fetchAll(admin, "user_profiles", "user_id, email"),
    fetchAll(admin, "business_profiles", "user_id, business_name, created_at"),
  ]);

  const profileByUser = {};
  for (const p of profiles) profileByUser[p.user_id] = p;

  // A user can have more than one business profile; show the oldest, which is
  // the one they onboarded with.
  const businessByUser = {};
  for (const b of businesses) {
    if (!b.business_name) continue;
    const seen = businessByUser[b.user_id];
    if (!seen || new Date(b.created_at) < new Date(seen.created_at)) businessByUser[b.user_id] = b;
  }

  // Aggregate per user: revenue (net of refunds) vs our AI cost (COGS).
  const byUser = {};
  const ensure = (id) =>
    (byUser[id] ||= {
      user_id: id, revenue: 0, refunded: 0, cogs: 0, plan: "free",
      // Kept apart, not summed: subscription credits expire at period end while
      // purchased credits roll over, so one number hides which is about to lapse.
      subBalance: 0, creditBalance: 0,
    });

  for (const p of payments) {
    const u = ensure(p.user_id);
    u.revenue += Number(p.amount_usd || 0);
    u.refunded += Number(p.refunded_usd || 0);
  }
  for (const d of debits) {
    ensure(d.user_id).cogs += Number(d.est_cost_usd || 0);
  }
  for (const c of credits) {
    const u = ensure(c.user_id);
    u.plan = c.plan;
    u.subBalance = c.subscription_balance || 0;
    u.creditBalance = c.balance || 0; // `balance` is the purchased/rollover pool.
  }

  const users = Object.values(byUser)
    .map((u) => {
      const net = u.revenue - u.refunded;
      const profile = profileByUser[u.user_id];
      return {
        ...u,
        email: profile?.email || null,
        // business_profiles is the only home for this. user_profiles has no name
        // we populate, so there is nothing to fall back to.
        business: businessByUser[u.user_id]?.business_name || null,
        net,
        profit: net - u.cogs,
        margin: net > 0 ? (net - u.cogs) / net : null,
      };
    })
    .sort((a, b) => b.net - a.net);

  const totals = users.reduce(
    (t, u) => ({ revenue: t.revenue + u.net, cogs: t.cogs + u.cogs }),
    { revenue: 0, cogs: 0 }
  );
  totals.profit = totals.revenue - totals.cogs;
  totals.margin = totals.revenue > 0 ? totals.profit / totals.revenue : null;

  return <RevenueDashboard totals={totals} users={users} />;
}
