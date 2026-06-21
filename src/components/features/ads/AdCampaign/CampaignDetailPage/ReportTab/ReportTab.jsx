"use client";

import ReportRead from "./ReportRead";
import ReportAlerts from "./ReportAlerts";
import ReportPlan from "./ReportPlan";
import ReportNumbers from "./ReportNumbers";
import { ReportEmpty, ReportLoading, AnalysisSkeleton, formatRelative } from "./ReportStates";
import { WINDOW_LABEL } from "./reportWindows";

/**
 * Report tab body — the on-demand analysis as a memo (single column): the read
 * (verdict + the number that matters), operational alerts, the recommended moves
 * with their reasons (actions + findings fused), then the numbers as collapsed
 * evidence. The window filter + Reanalyze controls live in the tabs row (rendered
 * by the parent via ReportControls); their state comes in through `report`.
 */
export default function ReportTab({ campaignId, health, diagnoses = [], actions = [], onRefresh, report }) {
  const { running, error, timeWindow, setTimeWindow, scoped, scoping, scopeEmpty, scopeError } = report;

  if (!health && running) return <ReportLoading />;
  if (!health) return <ReportEmpty error={error} />;

  // Operational problems and any critical finding outrank the read — float up as
  // alerts. The rest are non-actionable context shown under the recommendations.
  const isAlert = (d) => d.severity === "critical" || d.signal_data?.operational;
  const alerts = diagnoses.filter(isAlert);
  const rest = diagnoses.filter((d) => !isAlert(d));

  return (
    <div className="max-w-2xl mx-auto pb-12">
      <p className="text-[12px] text-slate/60 py-4">
        Analyzed <span className="text-ink/80">{health.computed_at ? formatRelative(new Date(health.computed_at)) : "just now"}</span>
      </p>

      {running ? (
        <AnalysisSkeleton />
      ) : (
        <div className="space-y-8">
          <ReportRead health={health} />
          <ReportAlerts alerts={alerts} />
          <ReportPlan actions={actions} findings={rest} campaignId={campaignId} onRefresh={onRefresh} />
          <ReportNumbers
            signals={scoped || health.signals}
            timeWindow={timeWindow}
            onWindowChange={setTimeWindow}
            scopedWindow={timeWindow !== "maximum" && scoped ? WINDOW_LABEL[timeWindow] : null}
            numbersLoading={scoping}
            numbersEmpty={scopeEmpty}
            emptyWindowLabel={scopeEmpty ? WINDOW_LABEL[timeWindow] : null}
          />
          {scopeError && <p className="text-[12px] text-apricot">{scopeError}</p>}
        </div>
      )}

      {error && <p className="text-[12px] text-apricot mt-4">{error}</p>}
    </div>
  );
}
