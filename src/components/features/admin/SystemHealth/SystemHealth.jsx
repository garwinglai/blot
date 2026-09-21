import HealthStat from "./HealthStat";

// Ops health at a glance for the team. Read-only.
//
// ⚠️ THE SYNC-PIPELINE CARD IS GONE, ON PURPOSE. It was a dead-man's-switch on the
// daily sync-metrics cron, and that cron was removed in the 2026-09 cleanup — Meta
// numbers are now read live when someone looks, and the ledger is filled by each
// analysis. A card watching a job that no longer exists would have sat permanently
// red, which is worse than no card: the one signal nobody trusts is the one that is
// always on. What's left is what is still true — who is connected, what is running,
// and whether each surviving job is ticking.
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

// Per-job status shown beside each scheduled job. "unknown" is deliberately quiet: a
// job with no heartbeat yet has not failed, it just hasn't ticked since this shipped.
const JOB_STATUS = {
  ok: { dot: "bg-sage", label: "Healthy", text: "text-sage" },
  late: { dot: "bg-apricot", label: "Late", text: "text-apricot" },
  failing: { dot: "bg-apricot", label: "Failing", text: "text-apricot-deep" },
  unknown: { dot: "bg-slate/40", label: "No data", text: "text-slate" },
};

// "4m ago" / "3h ago" / "2d ago" — the only thing anyone reads on this row first.
function ago(minutes) {
  if (minutes == null) return "never";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function SystemHealth({ freshestDate, activeIntegrations, expiredTokens, liveCampaigns, cronHealth }) {
  // Freshest ad data = the newest day in the metrics ledger, which is now filled by
  // each analysis rather than a nightly sweep. Purely informational: old data with no
  // live campaigns is expected, and with nobody analyzing it is expected too.
  const dataDetail =
    liveCampaigns > 0
      ? `${liveCampaigns} campaign${liveCampaigns === 1 ? "" : "s"} delivering`
      : "No campaigns live right now";

  // Scheduled-job rollup. Jobs that have never reported are counted as "waiting", not
  // as problems — otherwise the first render after a deploy reads as a total outage.
  const jobs = cronHealth?.jobs || [];
  const problems = cronHealth?.problems || 0;
  const waiting = jobs.filter((j) => j.status === "unknown").length;
  const jobsSummary = problems
    ? `${problems} of ${jobs.length} need attention`
    : waiting === jobs.length && jobs.length
      ? "Waiting for first heartbeats"
      : `${cronHealth?.healthy || 0} of ${jobs.length} healthy${waiting ? `, ${waiting} waiting` : ""}`;
  const jobsTone = problems ? "text-apricot" : "text-slate";

  return (
    <div className="mx-auto max-w-4xl">
      <header className="mb-6">
        <h1 className="text-xl font-semibold text-ink">System health</h1>
        <p className="mt-1 text-sm text-slate">
          Scheduled jobs and Meta connections. If a signal goes red, the team has already been emailed.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <HealthStat
          label="Live campaigns"
          value={liveCampaigns}
          detail={liveCampaigns > 0 ? "Spending on Meta right now" : "Nothing delivering"}
          tone="neutral"
        />
        <HealthStat
          label="Freshest ad data"
          value={fmtDate(freshestDate)}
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
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="text-sm font-semibold text-ink">Scheduled jobs</h2>
          <p className={`text-xs ${jobsTone}`}>{jobsSummary}</p>
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate/20 bg-paper/70">
          {jobs.map((c, i) => {
            const s = JOB_STATUS[c.status] || JOB_STATUS.unknown;
            return (
              <div
                key={c.path}
                className={`flex items-center justify-between gap-4 px-5 py-3 ${i > 0 ? "border-t border-slate/10" : ""}`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${s.dot}`}
                    title={s.label}
                    aria-label={s.label}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{c.path}</p>
                    <p className="truncate text-xs text-slate">{c.role}</p>
                    <p className={`truncate text-xs ${s.text}`}>{c.detail}</p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-medium text-ink">{ago(c.minutesAgo)}</p>
                  <p className="text-xs text-slate">{c.cadence}</p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate">
          Each job records a heartbeat when it finishes, including runs with nothing to do.
          A job going quiet past its schedule is the signal, so silence here means stopped, not idle.
        </p>
      </section>
    </div>
  );
}
