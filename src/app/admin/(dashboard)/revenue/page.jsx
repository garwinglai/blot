import { createAdminClient } from "@/services/database/admin";
import RevenueDashboard from "@/components/features/admin/RevenueDashboard/RevenueDashboard";

export const metadata = { title: "Revenue | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function RevenuePage() {
  const admin = createAdminClient();
  const [{ data: payments }, { data: debits }, { data: credits }] = await Promise.all([
    admin.from("payments").select("user_id, amount_usd, refunded_usd, status"),
    admin.from("credit_ledger").select("user_id, est_cost_usd").eq("reason", "debit"),
    admin.from("user_credits").select("user_id, plan, balance, subscription_balance"),
  ]);

  // Aggregate per user: revenue (net of refunds) vs our AI cost (COGS).
  const byUser = {};
  const ensure = (id) =>
    (byUser[id] ||= { user_id: id, revenue: 0, refunded: 0, cogs: 0, plan: "free", balance: 0 });

  for (const p of payments || []) {
    const u = ensure(p.user_id);
    u.revenue += Number(p.amount_usd || 0);
    u.refunded += Number(p.refunded_usd || 0);
  }
  for (const d of debits || []) {
    ensure(d.user_id).cogs += Number(d.est_cost_usd || 0);
  }
  for (const c of credits || []) {
    const u = ensure(c.user_id);
    u.plan = c.plan;
    u.balance = (c.balance || 0) + (c.subscription_balance || 0);
  }

  const users = Object.values(byUser)
    .map((u) => {
      const net = u.revenue - u.refunded;
      return { ...u, net, profit: net - u.cogs, margin: net > 0 ? (net - u.cogs) / net : null };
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
