import { PLAN_LIMITS, PLAN_FEATURES } from "@/constants/plans";
import { CheckIcon } from "@heroicons/react/24/outline";

export default function PlanCard({ plan, onUpgrade }) {
  const planKey = plan.name?.toLowerCase() || "free";
  const features = PLAN_FEATURES[planKey] || PLAN_FEATURES.free;
  const limit = PLAN_LIMITS[planKey] || PLAN_LIMITS.free;
  const isFree = planKey === "free" || plan.price === 0;

  return (
    <div>
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Current plan</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-lg font-medium text-bg-dark">{plan.name}</h3>
              <span className="px-2 py-1 bg-primary/10 text-primary text-xs rounded-full">
                Current
              </span>
            </div>
            <p className="text-sm text-neutral-dark/80 mb-4">
              {plan.description}
            </p>
            
            <div className="space-y-2 text-sm text-neutral-dark/70">
              {features.map((feature, index) => (
                <div key={index} className="flex items-start gap-2">
                  <CheckIcon className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                  <span>{feature}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-light text-bg-dark mb-1">
              ${plan.price}
            </div>
            <div className="text-xs text-neutral-dark/60">per month</div>
          </div>
        </div>

        {onUpgrade && (
          <button
            onClick={onUpgrade}
            className="w-full py-3 bg-primary text-white rounded-full font-medium hover:bg-primary-light transition-all duration-300 shadow-sm hover:shadow-md"
          >
            {isFree ? "Upgrade Plan" : "Change Plan"}
          </button>
        )}
      </div>
    </div>
  );
}
