export default function PlanCard({ plan, onUpgrade }) {
  const isFree = plan.name === "Free" || plan.price === 0;

  return (
    <div className="mb-12">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Current plan</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="text-lg font-medium text-bg-dark">{plan.name}</h3>
              {isFree && (
                <span className="px-2 py-1 bg-primary/10 text-primary text-xs rounded-full">
                  Current
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-dark/80 mb-4">
              {plan.description}
            </p>
            
            {isFree && (
              <div className="space-y-2 text-sm text-neutral-dark/70">
                <p>• Limited to 100 AI tokens/month</p>
                <p>• Basic features only</p>
                <p>• Community support</p>
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-3xl font-light text-bg-dark mb-1">
              ${plan.price}
            </div>
            <div className="text-xs text-neutral-dark/60">per month</div>
          </div>
        </div>

        {isFree && onUpgrade && (
          <button
            onClick={onUpgrade}
            className="w-full py-3 bg-primary text-white rounded-full font-medium hover:bg-primary-light transition-all duration-300 shadow-sm hover:shadow-md"
          >
            Upgrade to Pro
          </button>
        )}
      </div>
    </div>
  );
}
