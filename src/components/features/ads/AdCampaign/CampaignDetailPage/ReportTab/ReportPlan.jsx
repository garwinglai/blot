"use client";

import ReportActionItem from "./ReportActionItem";

const SEVERITY_DOT = { critical: "bg-red-500", warning: "bg-apricot", watch: "bg-amber-400", info: "bg-slate/40" };

/**
 * What I'd do — the recommended moves, each with its reason and inline approve/
 * deny/chat (actions and their reasoning fused into one decision list). Findings
 * that don't map to a move drop to a quieter "Also worth knowing" note so the
 * user still sees them without mistaking them for actions.
 */
export default function ReportPlan({ actions = [], findings = [], campaignId, onRefresh }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-ink mb-3">What I'd do</h3>
      {actions.length > 0 ? (
        <div className="space-y-5">
          {actions.map((action, i) => (
            <ReportActionItem key={action.id} index={i + 1} action={action} campaignId={campaignId} onStatusChange={onRefresh} />
          ))}
        </div>
      ) : (
        <p className="text-[13px] text-slate/55 italic">Nothing to act on right now. This campaign is running as expected.</p>
      )}

      {findings.length > 0 && (
        <div className="mt-8">
          <h3 className="text-[13px] font-semibold text-ink mb-3">Also worth knowing</h3>
          <div className="space-y-4">
            {findings.map((d) => (
              <div key={d.id} className="flex gap-2.5">
                <span className={`inline-block w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${SEVERITY_DOT[d.severity] || "bg-slate/40"}`} aria-hidden="true" />
                <div>
                  <p className="text-[13px] font-medium text-ink">{d.title}</p>
                  {d.description && <p className="text-[12px] text-slate/70 leading-relaxed mt-0.5">{d.description}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
