"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useCampaignPlan } from "@/hooks/campaign";

// Three lifecycle steps a draft moves through before it can launch on Meta.
// Active step is derived from plan.status; the matching copy tells the user
// the single next thing to do without ambiguity.
const STEPS = [
  {
    key: "plan",
    label: "Plan",
    title: "Approve the plan",
    body:
      "Open the Plan tab, review the strategy, and approve. Approving locks in the targeting, budget, and audiences so Blot can start preparing creatives.",
  },
  {
    key: "creative",
    label: "Creatives",
    title: "Review your creatives",
    body:
      "Blot generates a starter creative batch on approval. Open the Plan tab to review them, swap any you don't like, or import your own.",
  },
  {
    key: "launch",
    label: "Launch",
    title: "Push to Meta",
    body:
      "Everything's ready. Launch from the Plan tab — campaigns ship as Paused so you can do a final check inside Meta before going live.",
  },
];

function computeStep(plan) {
  if (!plan || plan.status === "draft" || plan.status === "planning") return "plan";
  if (plan.status === "approved") return "launch";
  return "plan";
}

export default function DraftOverviewTab({ campaign, onSwitchToPlan }) {
  const { plan, isLoading } = useCampaignPlan(campaign?.id);

  if (isLoading) return <div className="max-w-2xl mx-auto h-32" aria-busy="true" />;

  const stepKey = computeStep(plan);
  const step = STEPS.find((s) => s.key === stepKey) || STEPS[0];

  return (
    <div className="max-w-2xl mx-auto pb-12">
      <header className="mb-8">
        <h2 className="text-[15px] font-semibold text-ink mb-1">Where you are</h2>
        <p className="text-[13px] text-slate leading-relaxed">
          This campaign is still in planning — nothing is on Meta yet. Here's the next move.
        </p>
      </header>

      <StepRow activeKey={stepKey} />

      <div className="mt-8 rounded-xl border border-slate/15 bg-paper px-5 py-4">
        <p className="text-[11px] uppercase tracking-wide text-plum/80 font-medium mb-1.5">Next step</p>
        <h3 className="text-[15px] font-semibold text-ink mb-2">{step.title}</h3>
        <p className="text-[13px] text-slate leading-relaxed mb-4">{step.body}</p>
        <button
          type="button"
          onClick={onSwitchToPlan}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-plum hover:text-plum/80 transition-colors"
        >
          Open Plan tab
          <ArrowRightIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      <p className="mt-6 text-[12px] text-slate/70 leading-relaxed">
        Want to change anything? Just keep chatting with Blot — edits flow back into this plan.
      </p>
    </div>
  );
}

function StepRow({ activeKey }) {
  const idx = STEPS.findIndex((s) => s.key === activeKey);
  return (
    <ol className="flex items-center gap-2">
      {STEPS.map((s, i) => {
        const state = i < idx ? "done" : i === idx ? "active" : "future";
        return (
          <li key={s.key} className="flex items-center gap-2">
            <Dot state={state} />
            <span
              className={`text-[12px] ${
                state === "active"
                  ? "text-ink font-medium"
                  : state === "done"
                  ? "text-slate"
                  : "text-slate/50"
              }`}
            >
              {s.label}
            </span>
            {i < STEPS.length - 1 && <span className="text-slate/30 text-[10px] mx-1">━━</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Dot({ state }) {
  if (state === "done") {
    return (
      <span className="w-4 h-4 rounded-full bg-plum flex items-center justify-center text-paper text-[9px]">
        ✓
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className="relative w-4 h-4 rounded-full border-2 border-plum bg-paper flex items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-plum animate-ping opacity-25" />
        <span className="relative w-1.5 h-1.5 rounded-full bg-plum" />
      </span>
    );
  }
  return <span className="w-4 h-4 rounded-full border-2 border-slate/25" />;
}
