"use client";

const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "creative", label: "Creatives" },
  { key: "launch", label: "Launch" },
];

const FINAL_BUTTON_COPY = "Approve plan";
const NEXT_BUTTON_COPY = "Next";

export default function WizardFooter({ currentStep = "plan" }) {
  const currentIdx = STEPS.findIndex((s) => s.key === currentStep);
  const isFinalStep = currentIdx === STEPS.length - 1;
  const buttonCopy = isFinalStep ? FINAL_BUTTON_COPY : NEXT_BUTTON_COPY;

  return (
    <div className="sticky bottom-0 left-0 right-0 z-30 bg-paper/95 backdrop-blur border-t border-slate/15">
      <div className="px-6 py-3.5 max-w-2xl mx-auto flex items-center justify-between gap-6">
        <div className="flex items-center gap-2 min-w-0">
          {STEPS.map((step, i) => (
            <div key={step.key} className="flex items-center gap-2">
              <StepDot state={i < currentIdx ? "done" : i === currentIdx ? "active" : "future"} />
              <span className={`text-[12px] ${i === currentIdx ? "font-medium text-ink" : i < currentIdx ? "text-slate" : "text-slate/50"}`}>
                {step.label}
              </span>
              {i < STEPS.length - 1 && (
                <span className="text-slate/30 text-[10px] mx-1">━━━</span>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          className="px-4 py-2 rounded-lg bg-plum text-on-plum text-[13px] font-medium hover:bg-plum/90 transition-colors whitespace-nowrap"
        >
          {buttonCopy}
        </button>
      </div>
    </div>
  );
}

function StepDot({ state }) {
  if (state === "done") {
    return (
      <span className="w-4 h-4 rounded-full bg-plum flex items-center justify-center text-on-plum text-[9px]">✓</span>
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
