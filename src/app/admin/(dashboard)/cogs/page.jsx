import { createAdminClient } from "@/services/database/admin";
import { rollUpCogs } from "@/lib/billing/cogsByProvider";
import CogsReconciliation from "@/components/features/admin/CogsReconciliation/CogsReconciliation";

export const metadata = { title: "COGS | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function CogsPage() {
  const admin = createAdminClient();
  // Debits only — grants and refunds are credit movements, not provider spend.
  const { data: debits } = await admin
    .from("credit_ledger")
    .select("created_at, model, est_cost_usd, metadata")
    .eq("reason", "debit")
    .order("created_at", { ascending: false })
    .limit(50000);

  return <CogsReconciliation {...rollUpCogs(debits || [])} />;
}
