"use client";

const TOTAL_STEPS = 3;

export default function StepProgress({ currentStep }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-sm text-slate">
        Step {currentStep} of {TOTAL_STEPS}
      </p>
      <div className="flex gap-2">
        {Array.from({ length: TOTAL_STEPS }, (_, i) => (
          <div
            key={i}
            className={`h-1.5 w-8 rounded-full transition-colors ${
              i + 1 <= currentStep ? "bg-plum" : "bg-slate/20"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
