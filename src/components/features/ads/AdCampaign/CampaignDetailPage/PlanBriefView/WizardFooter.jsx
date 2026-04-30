"use client";

const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "creative", label: "Creatives" },
  { key: "launch", label: "Launch" },
];

// Maps plan.status → which wizard step the user is on. Until Phase 6 ships
// the creative pipeline, an approved plan jumps the wizard to the launch
// step (skipping the empty creatives step).
function statusToStep(status) {
  if (status === "approved") return "launch";
  if (status === "pushed") return null; // all done
  return "plan";
}

// Returns the primary action for the current state. Step 1 (plan) calls
// onApprove. Final step (launch) calls onPush. Creatives step is a future
// state — its button is disabled with a "coming soon" hint.
function actionFor({ status, onApprove, onPush }) {
  if (status === "draft") return { label: "Approve plan", handler: onApprove, disabled: false };
  if (status === "approved") return { label: "Push to Meta", handler: onPush, disabled: false };
  if (status === "pushed") return { label: "Pushed", handler: null, disabled: true };
  return { label: "Approve plan", handler: onApprove, disabled: false };
}

export default function WizardFooter({ status, onApprove, onPush, busy, error, blocked }) {
  const currentStep = statusToStep(status);
  const action = actionFor({ status, onApprove, onPush });

  return (
    <div className="sticky bottom-0 left-0 right-0 z-30 -mr-3 bg-paper/95 backdrop-blur border-t border-slate/15">
      {(error || blocked) && (
        <div className="px-4 py-2 max-w-2xl mx-auto">
          <p className="text-[12px] text-apricot leading-relaxed">{blocked || error}</p>
        </div>
      )}
      <div className="px-4 py-3 max-w-2xl mx-auto flex items-center justify-between gap-6">
        <div className="flex items-center gap-2 min-w-0">
          {STEPS.map((step, i) => {
            const currentIdx = STEPS.findIndex((s) => s.key === currentStep);
            const state = currentIdx === -1 ? "done" : i < currentIdx ? "done" : i === currentIdx ? "active" : "future";
            return (
              <div key={step.key} className="flex items-center gap-2">
                <StepDot state={state} />
                <span className={`text-[12px] ${state === "active" ? "font-medium text-ink" : state === "done" ? "text-slate" : "text-slate/50"}`}>
                  {step.label}
                </span>
                {i < STEPS.length - 1 && <span className="text-slate/30 text-[10px] mx-1">━━━</span>}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => action.handler && action.handler()}
          disabled={action.disabled || busy || !action.handler}
          className="px-4 py-2 rounded-lg bg-plum text-paper text-[13px] font-medium hover:bg-plum/90 transition-colors whitespace-nowrap disabled:bg-slate/30 disabled:cursor-not-allowed"
        >
          {busy ? "Working…" : action.label}
        </button>
      </div>
    </div>
  );
}

function StepDot({ state }) {
  if (state === "done") {
    return <span className="w-4 h-4 rounded-full bg-plum flex items-center justify-center text-paper text-[9px]">✓</span>;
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
