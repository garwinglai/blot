"use client";

import { CheckIcon, ClockIcon } from "@heroicons/react/24/solid";

// One row of the launch checklist. State drives the leading indicator:
//   done    → filled plum check
//   active  → plum spinner (Meta is working on this step right now)
//   held    → amber clock (created, but waiting on something — e.g. app review)
//   pending → hollow grey circle
export default function ChecklistRow({ label, detail, note, state }) {
  const dim = state === "pending";
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0">
        <Indicator state={state} />
      </span>
      <div className="min-w-0">
        <p className={`text-[13px] font-medium ${dim ? "text-slate/50" : "text-ink"}`}>{label}</p>
        {note ? (
          <p className={`text-[12px] mt-0.5 ${state === "held" ? "text-amber-600" : "text-slate"}`}>{note}</p>
        ) : detail ? (
          <p className={`text-[12px] mt-0.5 ${dim ? "text-slate/40" : "text-slate"}`}>{detail}</p>
        ) : null}
      </div>
    </div>
  );
}

function Indicator({ state }) {
  if (state === "done") {
    return (
      <span className="w-5 h-5 rounded-full bg-plum flex items-center justify-center">
        <CheckIcon className="w-3 h-3 text-cream" />
      </span>
    );
  }
  if (state === "active") {
    return <span className="w-5 h-5 rounded-full border-2 border-plum border-t-transparent animate-spin" />;
  }
  if (state === "held") {
    return (
      <span className="w-5 h-5 rounded-full bg-amber-500/15 flex items-center justify-center">
        <ClockIcon className="w-3 h-3 text-amber-600" />
      </span>
    );
  }
  return <span className="w-5 h-5 rounded-full border-2 border-slate/25" />;
}
