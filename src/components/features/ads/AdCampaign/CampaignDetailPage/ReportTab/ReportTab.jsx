"use client";

import ReportRead from "./ReportRead";
import ReportAlerts from "./ReportAlerts";
import ReportPlan from "./ReportPlan";
import ReportNumbers from "./ReportNumbers";
import { ReportEmpty, ReportLoading, AnalysisSkeleton, formatRelative } from "./ReportStates";
import { WINDOW_LABEL } from "./reportWindows";

/**
 * Report tab — the analysis as a memo, in three layers of depth:
 *   1. the glance — verdict + the one number that matters (ReportRead)
 *   2. what I'd do — the ranked moves (ReportPlan)
 *   3. the proof — numbers, conversion path, who's carrying it (ReportNumbers)
 * Operational alerts (rejected, not delivering, pixel) float above the read.
 */
export default function ReportTab({ campaignId, health, diagnoses = [], actions = [], onRefresh, onLinkProduct, report }) {
  const { running, error, timeWindow, setTimeWindow, scoped, scoping, scopeEmpty, scopeError } = report;

  function handlePlatformCta(cta) {
    if (cta?.type === "link_product") onLinkProduct?.();
  }

  if (!health && running) return <ReportLoading />;
  if (!health) return <ReportEmpty error={error} />;

  // Operational problems and any critical finding outrank the read — float up as
  // alerts. Platform findings (link product) are moves, handled in ReportPlan.
  const isAlert = (d) => d.severity === "critical" || d.signal_data?.operational;
  const alerts = diagnoses.filter(isAlert);
  const moves = diagnoses.filter((d) => !isAlert(d));

  return (
    <div className="max-w-2xl mx-auto pb-16">
      <p className="text-[12px] text-slate py-4">
        Analyzed <span className="text-ink/70">{health.computed_at ? formatRelative(new Date(health.computed_at)) : "just now"}</span>
      </p>

      {running ? (
        <AnalysisSkeleton />
      ) : (
        <div className="space-y-10">
          <div className="space-y-5">
            <ReportAlerts alerts={alerts} />
            <ReportRead health={health} />
          </div>
          <ReportPlan actions={actions} findings={moves} campaignId={campaignId} onRefresh={onRefresh} onPlatformCta={handlePlatformCta} />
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
