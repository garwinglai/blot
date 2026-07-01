import AdminLoginPage from "@/components/features/admin/AdminLogin/AdminLoginPage";
import { safeRedirect } from "@/lib/utils/safeRedirect";

export const metadata = { title: "Login | Admin | Blot" };

export default async function AdminLogin({ searchParams }) {
  const params = await searchParams;
  const next = safeRedirect(params?.next, "/admin/playbooks");
  return <AdminLoginPage next={next} />;
}
