import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";

// Replica of CampaignActionApprovalCard: monitoring alert + warning + approve/defer.
export default function ApprovalVisual() {
  return (
    <div className="w-full max-w-sm bg-paper border border-slate/15 rounded-lg px-4 py-3.5 shadow-xl shadow-ink/5">
      <div className="mb-2.5">
        <p className="text-[13px] font-semibold text-ink leading-tight">Pause this ad set?</p>
        <p className="text-[11px] text-slate/65 mt-0.5">Retargeting · Set B</p>
      </div>

      <p className="text-[13px] text-ink/85 leading-snug">
        It has spent $96 over 3 days and brought in 2 sales.
      </p>

      <div className="mt-3 border-l-2 border-apricot/70 pl-3 py-0.5">
        <div className="flex items-start gap-2">
          <ExclamationTriangleIcon className="w-3.5 h-3.5 text-apricot shrink-0 mt-0.5" />
          <p className="text-[12px] text-ink/85 leading-snug">
            Cost per sale is $48, above your $40 margin.
          </p>
        </div>
        <span className="mt-1 inline-block text-[10px] text-slate/65 underline underline-offset-2 decoration-slate/30">
          Why?
        </span>
      </div>

      <div className="mt-4 flex items-center justify-end gap-2">
        <span className="px-3 py-1.5 rounded-lg text-[12px] text-slate">Remind me later</span>
        <span className="px-3 py-1.5 rounded-lg bg-coal text-cream text-[12px] font-medium">
          Pause ad set
        </span>
      </div>
    </div>
  );
}
