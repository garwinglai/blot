import { createAdminClient } from "@/services/database/admin";
import { gatherUsers } from "@/lib/admin/gatherUsers";
import UsersDashboard from "@/components/features/admin/UsersDashboard";

export const metadata = { title: "Users | Admin | Blot" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const users = await gatherUsers(createAdminClient());
  return <UsersDashboard users={users} />;
}
