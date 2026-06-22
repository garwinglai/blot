"use client";

import ReportActionItem from "./ReportActionItem";
import ReportPlatformItem from "./ReportPlatformItem";

/**
 * Layer 2 — what I'd do. The ranked moves, each with its reason and inline act
 * buttons. Platform moves (link a product, fix something on Blot) lead with a
 * navigation button, before the Meta moves. This is the point of the report.
 */
export default function ReportPlan({ actions = [], findings = [], campaignId, onRefresh, onPlatformCta }) {
  const platformActions = findings.filter((d) => d.signal_data?.platform_cta);
  const hasMoves = platformActions.length > 0 || actions.length > 0;

  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate mb-4">What I'd do</p>
      {hasMoves ? (
        <div className="space-y-6">
          {platformActions.map((d, i) => (
            <ReportPlatformItem key={d.id} index={i + 1} finding={d} onAction={onPlatformCta} />
          ))}
          {actions.map((action, i) => (
            <ReportActionItem key={action.id} index={platformActions.length + i + 1} action={action} campaignId={campaignId} onStatusChange={onRefresh} />
          ))}
        </div>
      ) : (
        <p className="text-[13px] text-ink/70">Running as expected. Nothing to act on right now.</p>
      )}
    </div>
  );
}
