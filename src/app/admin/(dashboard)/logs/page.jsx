import { createAdminClient } from "@/services/database/admin";
import LogsExplorer from "@/components/features/admin/LogsExplorer";

export const metadata = { title: "Logs | Admin | Blot" };
export const dynamic = "force-dynamic";

const WINDOWS = new Set([7, 30, 90]);
const ROW_CAP = 2000;

export default async function LogsPage({ searchParams }) {
  const sp = await searchParams;
  const days = WINDOWS.has(Number(sp?.days)) ? Number(sp.days) : 30;

  const admin = createAdminClient();
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const { data: rows } = await admin
    .from("event_logs")
    .select("id, created_at, level, source, event_type, message, context, user_id")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(ROW_CAP);

  const list = rows || [];
  const sources = [...new Set(list.map((r) => r.source).filter(Boolean))].sort();

  return <LogsExplorer rows={list} days={days} sources={sources} />;
}
