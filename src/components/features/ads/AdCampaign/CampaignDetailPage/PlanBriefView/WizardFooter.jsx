"use client";

import { CheckIcon, CheckCircleIcon } from "@heroicons/react/24/solid";

// Wizard collapse (BLOT-GENERIC-STRATEGIST-PLAN.md §4.5): the locked 3-step
// ladder is gone. A draft plan is one live panel; the three sections (Plan /
// Creatives / Review) are free navigation, never locked behind a status. The
// footer carries the two real confirm points:
//   1. Build the ads  — start the creative phase (shown until a cohort exists)
//   2. Launch to Meta — push (runs the cohort→Meta bridge itself), gated on
//      creatives being ready + pre-launch hard gates + compliance ack
const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "creative", label: "Creatives" },
  { key: "launch", label: "Review" },
];

// The single primary action. "Build the ads" while the cohort is empty, then
// "Launch to Meta" once creatives are staged. Launch disables (not hides) on
// unmet gates so the user can see what's left rather than wondering where the
// button went.
function actionFor({ onStartCreatives, onPush, hasWarning, creativesReady, cohortEmpty, isLaunched, hardGateBlocked, complianceBlocked }) {
  if (isLaunched) return { label: "Launched", handler: null, disabled: true };
  if (cohortEmpty) {
    return { label: "Build the ads", handler: onStartCreatives, disabled: false };
  }
  const blocked = !creativesReady || hardGateBlocked || complianceBlocked;
  return {
    label: hasWarning ? "Launch anyway" : "Launch to Meta",
    handler: blocked ? null : onPush,
    disabled: blocked,
  };
}

export default function WizardFooter({
  status,
  onStartCreatives,
  onPush,
  busy,
  // `warning` flips the launch label to "Launch anyway" when the server
  // returned requires_confirm — the warning copy itself surfaces in the
  // Review section's pre-launch gates, not here.
  warning,
  success,
  creativesReady = true,
  cohortEmpty = false,
  // Plan step is "complete" only when every data point on the Plan page is
  // filled (budget, schedule with a start date, region, etc.) — computed by the
  // parent from the same per-row conditions the brief renders. A draft existing
  // is NOT enough; an unset schedule leaves Plan unchecked.
  planComplete = false,
  viewedStep,
  onStepClick,
  // Pre-launch hard-gate state (Meta account / page / funding source) and
  // compliance ack. Either unmet disables launch.
  hardGateBlocked = false,
  complianceBlocked = false,
}) {
  const viewedIdx = STEPS.findIndex((s) => s.key === viewedStep);
  const isLaunched = status === "pushed" || !!success;
  const action = actionFor({
    onStartCreatives, onPush,
    hasWarning: !!warning, creativesReady, cohortEmpty, isLaunched,
    hardGateBlocked, complianceBlocked,
  });

  // Per-step completion. Plan is complete only when every data point on the
  // Plan page is filled (planComplete) — not merely because a draft exists.
  // Creatives are complete once the cohort has ready ads. Review is complete
  // once the plan is launched, or every pre-launch gate + compliance is cleared
  // and creatives are ready (i.e. launch is unblocked).
  const completedFor = (key) => {
    if (key === "plan") return planComplete;
    if (key === "creative") return !cohortEmpty && creativesReady;
    if (key === "launch") {
      return isLaunched || (!cohortEmpty && creativesReady && !hardGateBlocked && !complianceBlocked);
    }
    return false;
  };

  return (
    <div className="bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      <div className="px-4 py-3 max-w-2xl mx-auto flex items-center justify-between gap-6">
        <div className="flex items-center gap-2 min-w-0">
          {STEPS.map((step, i) => {
            const clickable = !!onStepClick && !isLaunched;
            const isViewed = i === viewedIdx;
            return (
              <div key={step.key} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clickable ? () => onStepClick(step.key) : undefined}
                  disabled={!clickable}
                  aria-current={isViewed ? "step" : undefined}
                  className={`flex items-center gap-2 rounded-full px-2 py-1 transition-colors ${
                    isViewed ? "bg-plum/10"
                    : clickable ? "hover:bg-slate/5 cursor-pointer" : "cursor-default"
                  }`}
                >
                  <SectionDot viewed={isViewed} completed={completedFor(step.key)} />
                  <span className={`text-[12px] ${isViewed ? "font-semibold text-ink" : "text-slate"}`}>
                    {step.label}
                  </span>
                </button>
                {i < STEPS.length - 1 && <span className="text-slate/30 text-[10px] mx-1">·</span>}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => action.handler && action.handler()}
          disabled={action.disabled || busy || !action.handler}
          className="px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors whitespace-nowrap disabled:bg-slate/30 disabled:cursor-not-allowed"
        >
          {busy ? "Working…" : action.label}
        </button>
      </div>
    </div>
  );
}

function SectionDot({ viewed, completed }) {
  // Four states:
  //   active + complete   → plum ring with a check inside
  //   active + incomplete → plum ring only (no dot, no ping)
  //   done + inactive     → filled plum check
  //   inactive            → quiet grey ring
  if (viewed && completed) {
    return (
      <span className="w-4 h-4 rounded-full border-2 border-plum bg-paper flex items-center justify-center">
        <CheckIcon className="w-2.5 h-2.5 text-plum" strokeWidth={3} />
      </span>
    );
  }
  if (viewed) {
    return <span className="w-4 h-4 rounded-full border-2 border-plum bg-paper" />;
  }
  if (completed) {
    return <CheckCircleIcon className="w-4 h-4 text-plum" />;
  }
  return <span className="w-4 h-4 rounded-full border-2 border-slate/30" />;
}
