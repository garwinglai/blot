"use client";

function StatCard({ label, value, color }) {
  const colorClasses = {
    default: "text-ink",
    red: "text-apricot-deep",
    yellow: "text-amber-deep",
    green: "text-sage-deep",
  };

  return (
    <div className="bg-paper/70 backdrop-blur-md border border-slate/20 rounded-2xl shadow-sm px-5 py-4">
      <p className="text-xs text-slate mb-1">{label}</p>
      <p className={`text-2xl font-semibold ${colorClasses[color] || colorClasses.default}`}>{value}</p>
    </div>
  );
}

export default function DashboardStats({ playbooks }) {
  const total = playbooks.length;
  const overdue = playbooks.filter((p) => p.status === "overdue").length;
  const dueSoon = playbooks.filter((p) => p.status === "due-soon").length;

  return (
    <div className="grid grid-cols-3 gap-4 mb-6">
      <StatCard label="Total Playbooks" value={total} color="default" />
      <StatCard label="Overdue" value={overdue} color={overdue > 0 ? "red" : "green"} />
      <StatCard label="Due Soon (30 days)" value={dueSoon} color={dueSoon > 0 ? "yellow" : "green"} />
    </div>
  );
}
