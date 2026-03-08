"use client";

const STEPS = [
  { label: "Learn", range: "Days 1-7", filled: true },
  { label: "Optimize", range: "Days 8-21", filled: false },
  { label: "Scale", range: "Day 22+", filled: false },
];

export default function OptimizationTracker({ plan, data }) {
  const pd = data || plan?.plan_data || {};
  const lp = pd.learning_phase;
  const commitment = pd.trust_builders?.post_launch_commitment;

  return (
    <div>
      <h4 className="text-sm font-medium text-ink mb-4">Optimization Plan</h4>

      <div className="flex items-start mb-5">
        {STEPS.map((step, i) => (
          <div key={step.label} className="flex items-start flex-1">
            <div className="flex flex-col items-center">
              <div
                className={`w-4 h-4 rounded-full ${
                  step.filled ? "bg-plum" : "border-2 border-slate/30"
                }`}
              />
              <p className={`text-[11px] font-medium mt-1.5 ${step.filled ? "text-plum" : "text-slate"}`}>
                {step.label}
              </p>
              <p className="text-[10px] text-slate">{step.range}</p>
            </div>
            {i < STEPS.length - 1 && (
              <div className="flex-1 mt-2">
                <div
                  className={`h-0.5 w-full ${
                    i === 0
                      ? "bg-gradient-to-r from-plum/50 to-slate/20"
                      : "bg-slate/15"
                  }`}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {lp?.explanation && (
        <div className="bg-plum/5 border-l-2 border-plum rounded-r-lg px-4 py-3 mb-3">
          <p className="text-sm text-ink/80 leading-relaxed">{lp.explanation}</p>
        </div>
      )}

      {commitment && (
        <p className="text-sm text-ink/60 leading-relaxed">{commitment}</p>
      )}
    </div>
  );
}
