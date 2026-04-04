import { redirect } from "next/navigation";
import { createClient } from "@/services/database/server";
import AdminShell from "@/components/features/admin/AdminShell/AdminShell";

export default async function AdminDashboardLayout({ children }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email?.endsWith("@blot.dev")) {
    redirect("/admin/login");
  }

  return <AdminShell user={user}>{children}</AdminShell>;
}
