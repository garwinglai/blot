"use client";

const STEPS = [
  { id: 1, label: "Who" },
  { id: 2, label: "What" },
  { id: 3, label: "Confirm" },
];

export function StepIndicator({ step, setStep, canProceedToStep2, canProceedToStep3 }) {
  const canNavigateTo = (stepId) => {
    if (stepId === 1) return true;
    if (stepId === 2) return canProceedToStep2;
    if (stepId === 3) return canProceedToStep3;
    return false;
  };

  return (
    <div className="flex items-center gap-4 mb-6">
      {STEPS.map((s, index) => (
        <div key={s.id} className="flex items-center gap-4">
          <button
            onClick={() => canNavigateTo(s.id) && setStep(s.id)}
            disabled={!canNavigateTo(s.id)}
            className={`text-sm font-medium transition-colors ${
              step === s.id
                ? "nav-glow-text"
                : "text-slate hover:text-ink disabled:opacity-40 disabled:hover:text-slate"
            }`}
          >
            {s.label}
          </button>
          {index < STEPS.length - 1 && <span className="text-silver">→</span>}
        </div>
      ))}
    </div>
  );
}
