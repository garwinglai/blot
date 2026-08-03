"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { summarizeUsage, fmtPct } from "@/lib/billing/usageSummary";
import { formatDate } from "@/lib/utils/dateFormat";
import UsageBar from "./UsageBar";

// Opens up-and-right off the dock button, same as the notifications dropdown.
const POSITION = "absolute left-full ml-2 bottom-0 w-72 z-50";

export default function UsagePopover({ status, loading, onClose }) {
  const { openPanel } = useWorkspace();
  const usage = summarizeUsage(status);

  const openBilling = () => {
    onClose();
    openPanel("settings", { tab: "billing" });
  };

  return (
    <div className={`${POSITION} bg-paper border border-slate/20 rounded-xl shadow-lg overflow-hidden`}>
      <div className="px-4 py-2.5 border-b border-slate/10 text-[11px] font-semibold uppercase tracking-wide text-slate/50">
        Usage
      </div>

      <div className="px-4 py-4 space-y-4">
        {loading ? (
          <p className="text-sm text-slate">Loading...</p>
        ) : !usage ? (
          <p className="text-sm text-slate">Couldn&apos;t load usage.</p>
        ) : (
          <>
            <UsageBar
              title={`${usage.planLabel} plan`}
              left={`${usage.planLeft.toLocaleString()} credits left`}
              pct={usage.usagePct}
              pctLabel={Math.round(usage.usagePct)}
              note={
                status.periodEnd
                  ? `${usage.isCanceling ? "Cancels" : "Resets"} ${formatDate(status.periodEnd)}`
                  : "Doesn't reset"
              }
            />

            {usage.purchasedTotal > 0 ? (
              <UsageBar
                title="Purchased credits"
                left={`${usage.purchasedLeft.toLocaleString()} credits left`}
                pct={usage.purchasedPct}
                pctLabel={fmtPct(usage.purchasedPct)}
                note="Never expires"
              />
            ) : (
              <p className="text-[11px] text-slate">
                No purchased credits. Top up in billing to keep going after your plan runs out.
              </p>
            )}
          </>
        )}
      </div>

      <button
        type="button"
        onClick={openBilling}
        className="w-full px-4 py-2.5 border-t border-slate/10 text-[13px] font-medium text-plum text-left hover:bg-slate/5 transition-colors"
      >
        Billing settings
      </button>
    </div>
  );
}
