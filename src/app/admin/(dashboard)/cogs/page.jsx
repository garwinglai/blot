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
  // .limit(50000) used to sit here, but the server's row cap beats any limit we
  // ask for, so this page and /admin/revenue disagreed on total AI cost. Page.
  const debits = await fetchAll(
    admin,
    "credit_ledger",
    "created_at, model, est_cost_usd, metadata",
    (q) => q.in("reason", COGS_LEDGER_REASONS).order("created_at", { ascending: false }),
  );

  return <CogsReconciliation {...rollUpCogs(debits)} />;
}
