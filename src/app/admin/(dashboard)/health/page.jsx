import { createAdminClient } from "@/services/database/admin";
import { checkSyncHealth } from "@/services/analysis/monitor/syncHealthCheck";
import { fetchCronHealth } from "@/services/cron/cronHealth";
import SystemHealth from "@/components/features/admin/SystemHealth/SystemHealth";

export const metadata = { title: "System health | Admin | Blot" };
export const dynamic = "force-dynamic";

// The job list is no longer duplicated here — it lives in services/cron/schedule.js
// alongside the heartbeat that grades it, so the page can never drift from what
// actually runs (this copy had been missing grant-credit-cycles entirely).

export default async function HealthPage() {
  const admin = createAdminClient();

  const [sync, cronHealth, { data: lastRun }, { data: integrations }, { count: liveCampaigns }] = await Promise.all([
    checkSyncHealth(admin),
    fetchCronHealth(admin),
    admin
      .from("cron_metrics")
      .select("run_date, users_processed, at_capacity_pct")
      .order("run_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("user_integrations")
      .select("token_expires_at")
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null),
    admin
      .from("campaigns")
      .select("id", { count: "exact", head: true })
      .eq("source", "blot")
      .eq("status", "live"),
  ]);

  const now = Date.now();
  const activeIntegrations = (integrations || []).length;
  const expiredTokens = (integrations || []).filter(
    (i) => i.token_expires_at && new Date(i.token_expires_at).getTime() < now,
  ).length;

  return (
    <SystemHealth
      sync={sync}
      lastRun={lastRun || null}
      activeIntegrations={activeIntegrations}
      expiredTokens={expiredTokens}
      liveCampaigns={liveCampaigns || 0}
      cronHealth={cronHealth}
    />
  );
}
