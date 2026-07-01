"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";

/**
 * Critical / operational alerts — the "is this even working" problems (rejected
 * by Meta, delivery stopped, budget spent out, pixel may not be firing). Shown
 * above the performance read because they outrank it: there is no point grading
 * a campaign that is not delivering or whose conversions are not being tracked.
 */
export default function ReportAlerts({ alerts = [] }) {
  if (!alerts.length) return null;
  return (
    <div className="space-y-2">
      {alerts.map((a) => (
        <div key={a.id} className="flex gap-2.5 rounded-lg border border-apricot/30 bg-apricot/[0.06] px-3.5 py-3">
          <ExclamationTriangleIcon className="w-4 h-4 text-apricot shrink-0 mt-px" aria-hidden="true" />
          <div>
            <p className="text-[13px] font-semibold text-ink leading-snug">{a.title}</p>
            {a.description && <p className="text-[12px] text-ink/60 leading-relaxed mt-0.5">{a.description}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
