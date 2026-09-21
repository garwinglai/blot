import { createAdminClient } from "@/services/database/admin";
import { fetchCronHealth } from "@/services/cron/cronHealth";
import SystemHealth from "@/components/features/admin/SystemHealth/SystemHealth";

export const metadata = { title: "System health | Admin | Blot" };
export const dynamic = "force-dynamic";

// The job list lives in services/cron/schedule.js, alongside the heartbeat
// that grades it, rather than being duplicated here, so this page can't drift
// from what actually runs.
//
// ⚠️ THE SYNC-PIPELINE READ IS GONE. It graded the daily sync-metrics cron off the
// `cron_metrics` table, and that cron was removed in the 2026-09 cleanup, so the
// check could only ever report a stall. The ledger's freshest date is still worth
// showing — each analysis fills it — so it is read directly here instead of through
// a health check that no longer has a job to grade.

export default async function HealthPage() {
  const admin = createAdminClient();

  const [cronHealth, { data: freshest }, { data: integrations }, { count: liveCampaigns }] = await Promise.all([
    fetchCronHealth(admin),
    admin
      .from("campaign_metrics_daily")
      .select("date")
      .order("date", { ascending: false })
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
      freshestDate={freshest?.date || null}
      activeIntegrations={activeIntegrations}
      expiredTokens={expiredTokens}
      liveCampaigns={liveCampaigns || 0}
      cronHealth={cronHealth}
    />
  );
}
