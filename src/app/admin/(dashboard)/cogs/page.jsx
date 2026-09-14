import { createAdminClient } from "@/services/database/admin";
import { fetchAll } from "@/services/database/fetchAll";
import { rollUpCogs } from "@/lib/billing/cogsByProvider";
import { COGS_LEDGER_REASONS } from "@/lib/billing/creditConfig";
import CogsReconciliation from "@/components/features/admin/CogsReconciliation/CogsReconciliation";

export const metadata = { title: "COGS | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function CogsPage() {
  const admin = createAdminClient();
  // Spend rows only — grants and refunds are credit movements, not provider
  // spend. Includes `comp` (work we gave away, e.g. onboarding): we still paid
  // for it, so it is COGS. See COGS_LEDGER_REASONS.
  // fetchAll, not a plain select: PostgREST's row cap silently truncates the
  // result, and a larger .limit() does not beat it. That would understate total AI cost.
  const debits = await fetchAll(
    admin,
    "credit_ledger",
    "created_at, model, est_cost_usd, metadata",
    (q) => q.in("reason", COGS_LEDGER_REASONS).order("created_at", { ascending: false }),
  );

  // ⚠️ Two sources, one roll-up. public_spend holds what we spend on people who
  // have no account yet (the /start brand crawl and landing audit, and the free
  // tools). With a no-card trial in front of every signup, that pre-account
  // spend is a real share of acquisition cost, so reading COGS without it
  // flatters margin.
  //
  // The shapes match on purpose (created_at, model, est_cost_usd, metadata), so
  // this is a concatenation and rollUpCogs needs no knowledge of either table.
  const publicSpend = await fetchAll(
    admin,
    "public_spend",
    "created_at, model, est_cost_usd, metadata",
    (q) => q.order("created_at", { ascending: false }),
  );

  return <CogsReconciliation {...rollUpCogs([...debits, ...publicSpend])} />;
}
