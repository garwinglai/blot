import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

// The proof: a chat moment showing the full loop — you ask, Blot returns an
// approvable campaign plan. Mirrors the real PlanVisual / approval card styling
// (plum-accented plan, check rows, ink action). Static preview, not interactive.
const PLAN_ROWS = [
  ["Budget", "$50 / day"],
  ["Objective", "Sales"],
  ["Audience", "Advantage+ and Lookalike"],
  ["Testing", "3 angles · 6 ads"],
];

export default function HeroVisual() {
  return (
    <div className="relative w-full max-w-md mx-auto md:mr-0">
      <div className="absolute -inset-5 -z-10 rounded-[2rem] bg-apricot/10 blur-3xl" />

      <div className="bg-paper border border-slate/15 rounded-2xl shadow-2xl shadow-ink/10 p-4 md:p-5 space-y-4">
        <div className="flex justify-end">
          <p className="max-w-[80%] bg-ink text-cream text-[13px] leading-snug rounded-2xl rounded-br-md px-3.5 py-2">
            Launch ads for my store, $50 a day.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <span className="w-4 h-4 rounded-full bg-plum/15 flex items-center justify-center text-[9px] font-bold text-plum">
              B
            </span>
            <span className="text-[11px] font-medium text-slate">Blot</span>
          </div>

          <div className="bg-paper border border-slate/15 border-l-2 border-l-plum/40 rounded-xl overflow-hidden">
            <div className="px-3.5 pt-3 pb-2 border-b border-slate/10">
              <p className="text-[13px] font-semibold text-ink">Your campaign plan</p>
            </div>
            <div className="px-3.5">
              {PLAN_ROWS.map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-center gap-2.5 py-2.5 border-b border-slate/10 last:border-b-0"
                >
                  <CheckCircleIcon className="w-4 h-4 text-plum shrink-0" />
                  <span className="w-20 shrink-0 text-[10px] text-slate uppercase tracking-wide">
                    {label}
                  </span>
                  <span className="min-w-0 flex-1 text-[12.5px] text-ink">{value}</span>
                </div>
              ))}
            </div>
            <div className="p-2.5">
              <div className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink text-cream text-[12.5px] font-semibold py-2.5">
                Approve and launch
                <ArrowRightIcon className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
