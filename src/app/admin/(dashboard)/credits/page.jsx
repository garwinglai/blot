import { gatherUsage } from "@/lib/admin/gatherUsage";
import UsageDashboard from "@/components/features/admin/UsageDashboard";

export const metadata = { title: "Usage | Admin | Blot" };
export const dynamic = "force-dynamic";

/**
 * The route stays /admin/credits. Only the name changed — credits and free trial
 * days are both "how much product is this account getting", and they were two
 * screens for one question.
 */
export default async function UsagePage() {
  const { users, recent } = await gatherUsage();
  return <UsageDashboard users={users} recent={recent} />;
}
