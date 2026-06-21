"use client";

import ReportAnalysis from "./ReportAnalysis";
import ReportActions from "./ReportActions";
import { ReportEmpty, ReportLoading, AnalysisSkeleton, ActionsSkeleton, formatRelative } from "./ReportStates";
import { WINDOW_LABEL } from "./reportWindows";

/**
 * Report tab body — the on-demand analysis surface: analysis (left) + recommended
 * actions (right). The window filter + Reanalyze controls live in the tabs row
 * (rendered by the parent via ReportControls); their state comes in through the
 * `report` prop (useCampaignReport).
 */
export default function ReportTab({ campaignId, health, diagnoses = [], actions = [], onRefresh, report }) {
  const { running, error, timeWindow, scoped, scoping, scopeEmpty, scopeError, runReport } = report;

  if (!health && running) return <ReportLoading />;
  if (!health) return <ReportEmpty onRun={runReport} error={error} running={running} />;

  return (
    <div className="max-w-5xl mx-auto pb-12">
      <p className="text-[12px] text-slate/60 py-4">
        Analyzed <span className="text-ink/80">{health.computed_at ? formatRelative(new Date(health.computed_at)) : "just now"}</span>
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8 lg:gap-10">
        {running ? (
          <AnalysisSkeleton />
        ) : (
          <div>
            <ReportAnalysis
              health={health}
              diagnoses={diagnoses}
              signals={scoped || health.signals}
              scopedWindow={timeWindow !== "maximum" && scoped ? WINDOW_LABEL[timeWindow] : null}
              numbersLoading={scoping}
              numbersEmpty={scopeEmpty}
              emptyWindowLabel={scopeEmpty ? WINDOW_LABEL[timeWindow] : null}
            />
            {scopeError && <p className="text-[12px] text-apricot mt-3">{scopeError}</p>}
          </div>
        )}
        {running ? <ActionsSkeleton /> : <ReportActions actions={actions} campaignId={campaignId} onRefresh={onRefresh} />}
      </div>

      {error && <p className="text-[12px] text-apricot mt-4">{error}</p>}
    </div>
  );
}
