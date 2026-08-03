"use client";

export default function StepProgress({ currentStep, totalSteps, label = "Step" }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-sm text-slate">
        {label} {currentStep} of {totalSteps}
      </p>
      <div className="flex gap-2">
        {Array.from({ length: totalSteps }, (_, i) => (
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
