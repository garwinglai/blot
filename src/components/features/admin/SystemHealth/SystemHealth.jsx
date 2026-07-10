import HealthStat from "./HealthStat";

// Ops health at a glance for the team. Read-only. The sync-pipeline card is the
// internal dead-man's-switch: it tracks whether the daily sync JOB ran (its
// heartbeat), not whether new ad data arrived — an idle account has old data
// while the pipeline is fine. If it goes red, alertOps already emailed the team.
function fmtDate(d) {
  if (!d) return "None yet";
  // Format the stored Y-M-D as-is. timeZone UTC keeps a stored calendar date from
  // sliding a day in the server's local zone (the timezone-slice trap).
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function SystemHealth({ sync, lastRun, activeIntegrations, expiredTokens, liveCampaigns, crons }) {
  // Pipeline health = did the sync job run recently. This is the alarm signal.
  const ranNever = sync?.lastRunDate == null;
  const pipelineTone = ranNever ? "neutral" : sync.stale ? "warn" : "good";
  const pipelineDetail = ranNever
    ? "No sync run recorded yet"
    : sync.stale
      ? `Last ran ${sync.runAgeDays} days ago — cron may have stopped`
      : lastRun
        ? `${lastRun.users_processed} users · ${lastRun.at_capacity_pct}% of the 5 min limit`
        : "Ran recently";

  // Freshest ad data = when delivery last produced metrics. Purely informational:
  // old data with no live campaigns is expected, not a failure.
  const dataDetail =
    liveCampaigns > 0
      ? `${liveCampaigns} campaign${liveCampaigns === 1 ? "" : "s"} delivering`
      : "No campaigns live right now";

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6">
        <h1 className="text-xl font-semibold text-ink">System health</h1>
        <p className="mt-1 text-sm text-slate">
          Crons and the sync pipeline. If a signal goes red, the team has already been emailed.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <HealthStat
          label="Sync pipeline"
          value={fmtDate(sync?.lastRunDate)}
          detail={pipelineDetail}
          tone={pipelineTone}
        />
        <HealthStat
          label="Freshest ad data"
          value={fmtDate(sync?.freshestDate)}
          detail={dataDetail}
          tone="neutral"
        />
        <HealthStat
          label="Meta connections"
          value={activeIntegrations}
          detail={expiredTokens > 0 ? `${expiredTokens} expired — needs reconnect` : "All tokens valid"}
          tone={expiredTokens > 0 ? "warn" : "good"}
        />
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold text-ink">Scheduled jobs</h2>
        <div className="overflow-hidden rounded-2xl border border-slate/20 bg-paper/70">
          {crons.map((c, i) => (
            <div
              key={c.path}
              className={`flex items-center justify-between gap-4 px-5 py-3 ${i > 0 ? "border-t border-slate/10" : ""}`}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{c.path}</p>
                <p className="truncate text-xs text-slate">{c.role}</p>
              </div>
              <p className="shrink-0 text-xs text-slate/70">{c.cadence}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
