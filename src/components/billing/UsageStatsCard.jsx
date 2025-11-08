export default function UsageStatsCard({ stats }) {
  return (
    <div className="max-w-sm">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Usage this month</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
        <div className="grid grid-cols-2 gap-4">
          {stats.map((stat, index) => (
            <div key={index} className="text-center">
              <div className="text-3xl font-light text-primary mb-2">
                {stat.value}
              </div>
              <div className="text-sm text-neutral-dark font-light">
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
