import HealthStat from "./HealthStat";

// Ops health at a glance for the team. Read-only. The freshness + last-run
// signals are the internal dead-man's-switch: if either goes stale, a cron
// stopped firing and alertOps has already emailed team@blot.dev.
function fmtDate(d) {
  if (!d) return "None yet";
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function SystemHealth({ sync, lastRun, activeIntegrations, expiredTokens, crons }) {
  const freshnessTone = sync?.stale ? "warn" : sync?.freshestDate ? "good" : "neutral";
  const freshnessDetail =
    sync?.ageDays === null
      ? "No synced data yet"
      : sync.stale
        ? `${sync.ageDays} days old — pipeline may have stalled`
        : `${sync.ageDays === 0 ? "Synced today" : `${sync.ageDays} day${sync.ageDays === 1 ? "" : "s"} old`}`;

  const capacity = lastRun?.at_capacity_pct;
  const runTone = capacity == null ? "neutral" : capacity > 70 ? "warn" : "good";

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
          label="Data freshness"
          value={fmtDate(sync?.freshestDate)}
          detail={freshnessDetail}
          tone={freshnessTone}
        />
        <HealthStat
          label="Last sync run"
          value={fmtDate(lastRun?.run_date)}
          detail={
            lastRun
              ? `${lastRun.users_processed} users · ${capacity}% of the 5 min limit`
              : "No run recorded"
          }
          tone={runTone}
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
