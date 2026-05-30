"use client";

const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "creative", label: "Creatives" },
  { key: "launch", label: "Review" },
];

// Furthest step the user has unlocked. Sticks at "launch" once status hits
// creatives_approved — the button label below is what flips back to
// "Approve creatives" if a chat edit demotes the plan.
function furthestUnlockedIdx(status) {
  if (status === "draft") return 0;
  if (status === "approved") return 1;
  if (status === "creatives_approved" || status === "pushed") return 2;
  return 0;
}

// Button label is driven purely by status, so navigating backward via the
// step dots doesn't change what the primary CTA does. Once the user reaches
// "creatives_approved", the CTA stays "Launch to Meta" until either the
// launch succeeds or a chat edit / creative change demotes the plan.
function actionFor({ status, onApprove, onApproveCreatives, onPush, hasWarning, creativesReady, isLaunched, hardGateBlocked }) {
  if (isLaunched) return { label: "Launched", handler: null, disabled: true };
  if (status === "draft") return { label: "Approve plan", handler: onApprove, disabled: false };
  if (status === "approved") {
    return {
      label: "Approve creatives",
      handler: onApproveCreatives,
      disabled: !creativesReady,
    };
  }
  if (status === "creatives_approved") {
    // Hard pre-launch gate failures (no Meta account, no page, no funding
    // source) block the launch button outright — see Phase 6 PreLaunchGates.
    if (hardGateBlocked) {
      return { label: "Launch to Meta", handler: null, disabled: true };
    }
    // Cohort drift: user re-edited the cohort after approve-creatives, so
    // the bridged generated_ads is stale. Block until they re-approve.
    if (!creativesReady) {
      return { label: "Launch to Meta", handler: null, disabled: true };
    }
    return {
      label: hasWarning ? "Launch anyway" : "Launch to Meta",
      handler: onPush,
      disabled: false,
    };
  }
  if (status === "pushed") return { label: "Launched", handler: null, disabled: true };
  return { label: "Approve plan", handler: onApprove, disabled: false };
}

export default function WizardFooter({
  status,
  onApprove,
  onApproveCreatives,
  onPush,
  busy,
  // `warning` is still accepted so the button label flips to "Launch anyway"
  // when the server returned `requires_confirm` — the warning copy itself
  // surfaces on the Launch review tab now, not here.
  warning,
  success,
  creativesReady = true,
  viewedStep,
  onStepClick,
  // Phase 6: pre-launch hard-gate state. When any hard gate fails, the
  // launch button is disabled regardless of the warning/blocked props.
  hardGateBlocked = false,
}) {
  const unlockedIdx = furthestUnlockedIdx(status);
  const viewedIdx = STEPS.findIndex((s) => s.key === viewedStep);
  const isLaunched = status === "pushed" || !!success;
  const action = actionFor({
    status, onApprove, onApproveCreatives, onPush,
    hasWarning: !!warning, creativesReady, isLaunched,
    hardGateBlocked,
  });

  return (
    <div className="bg-paper border-t border-slate/15 shadow-[0_-2px_8px_-2px_rgba(15,23,42,0.06)]">
      <div className="px-4 py-3 max-w-2xl mx-auto flex items-center justify-between gap-6">
        <div className="flex items-center gap-2 min-w-0">
          {STEPS.map((step, i) => {
            const state = i < unlockedIdx ? "done" : i === unlockedIdx ? "active" : "future";
            const clickable = i <= unlockedIdx && !!onStepClick && !isLaunched;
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
                  <StepDot state={state} viewed={isViewed} />
                  <span className={`text-[12px] ${
                    isViewed ? "font-semibold text-ink"
                    : state === "future" ? "text-slate/50"
                    : "text-slate"
                  }`}>
                    {step.label}
                  </span>
                </button>
                {i < STEPS.length - 1 && <span className="text-slate/30 text-[10px] mx-1">━━━</span>}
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

function StepDot({ state, viewed }) {
  // The viewed step always gets the strong blinking indicator, regardless of
  // whether it's a completed, unlocked, or future step. This keeps the user's
  // attention anchored to where they actually are.
  if (viewed) {
    return (
      <span className="relative w-4 h-4 rounded-full border-2 border-plum bg-paper flex items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-plum animate-ping opacity-25" />
        <span className="relative w-1.5 h-1.5 rounded-full bg-plum" />
      </span>
    );
  }
  if (state === "done") {
    return (
      <span className="w-4 h-4 rounded-full flex items-center justify-center text-cream text-[9px] bg-plum">✓</span>
    );
  }
  if (state === "active") {
    // Unlocked but not the viewed step — hollow plum-outlined circle with
    // no inner fill, so it can't be mistaken for the viewed/active step.
    return <span className="w-4 h-4 rounded-full border-2 border-plum bg-paper" />;
  }
  return <span className="w-4 h-4 rounded-full border-2 border-slate/25" />;
}
