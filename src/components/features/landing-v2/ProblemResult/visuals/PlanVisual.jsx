import { CheckCircleIcon } from "@heroicons/react/24/solid";

// Replica of PlanBlock: plum-accented plan with completed rows.
const ROWS = [
  ["Budget", "$50/day"],
  ["Objective", "Sales"],
  ["Audience", "Advantage+ and Lookalike"],
  ["Testing", "3 angles · 6 ads"],
];

export default function PlanVisual() {
  return (
    <div className="w-full max-w-sm bg-paper border border-slate/15 border-l-2 border-l-plum/30 rounded-lg shadow-xl shadow-ink/5 overflow-hidden">
      <div className="px-4 pt-3 pb-2 border-b border-slate/10">
        <p className="text-[13px] font-semibold text-ink">Your campaign plan</p>
      </div>
      <div className="px-4">
        {ROWS.map(([label, value]) => (
          <div
            key={label}
            className="flex items-center gap-3 py-3 border-b border-slate/10 last:border-b-0"
          >
            <CheckCircleIcon className="w-4 h-4 text-plum shrink-0" />
            <span className="w-24 shrink-0 text-[11px] text-slate uppercase tracking-wide">
              {label}
            </span>
            <span className="min-w-0 flex-1 text-[13px] text-ink">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
