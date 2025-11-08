export default function PlanCard({ plan }) {
  return (
    <div className="mb-12 max-w-sm">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Plan</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-light text-bg-dark">{plan.name}</h3>
            <p className="text-sm text-neutral-dark">{plan.description}</p>
          </div>
          <span className="text-2xl font-light text-primary">${plan.price}</span>
        </div>
      </div>
    </div>
  );
}
