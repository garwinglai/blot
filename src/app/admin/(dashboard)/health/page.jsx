import { createAdminClient } from "@/services/database/admin";
import { checkSyncHealth } from "@/services/analysis/monitor/syncHealthCheck";
import SystemHealth from "@/components/features/admin/SystemHealth/SystemHealth";

export const metadata = { title: "System health | Admin | Blot" };
export const dynamic = "force-dynamic";

// The scheduled jobs Blot runs, mirrored from vercel.json. Reference so the team
// knows what SHOULD be firing — the freshness + last-run signals below tell them
// whether it actually is.
const CRONS = [
  { path: "sync-metrics", cadence: "Daily · 6am UTC", role: "Pulls Meta metrics, analyzes, notifies" },
  { path: "monitor-campaign-plans", cadence: "Daily · 7:30am UTC", role: "Watch engine + stale-data backstop" },
  { path: "sync-ad-review", cadence: "Hourly", role: "Meta ad-approval polling" },
  { path: "sync-audience-matching", cadence: "Every 15 min", role: "Custom-audience match status" },
  { path: "sync-pixel-health", cadence: "Weekly · Mon 5am UTC", role: "Pixel event freshness" },
  { path: "aggregate-benchmarks", cadence: "Monthly · 1st 3am UTC", role: "Cross-account benchmark rollup" },
];

export default async function HealthPage() {
  const admin = createAdminClient();

  const [sync, { data: lastRun }, { data: integrations }, { count: liveCampaigns }] = await Promise.all([
    checkSyncHealth(admin),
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
      crons={CRONS}
    />
  );
}
