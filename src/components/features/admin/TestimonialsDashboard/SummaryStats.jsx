/**
 * The four numbers worth knowing at a glance.
 *
 * Conversion is the one that tells you where a problem lives. Low prompted
 * count means the ladder isn't reaching anyone. High prompted with low
 * submitted means the card itself is the problem.
 */
export default function SummaryStats({ prompted, submitted, avgRating, consented }) {
  const conversion = prompted > 0 ? Math.round((submitted / prompted) * 100) : 0;

  const stats = [
    { label: "Prompted", value: prompted },
    { label: "Submitted", value: `${submitted} (${conversion}%)` },
    { label: "Average rating", value: avgRating ? avgRating.toFixed(1) : "—" },
    { label: "Usable with a name", value: consented },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
      {stats.map((s) => (
        <div key={s.label} className="rounded-xl border border-slate/20 px-4 py-3">
          <div className="text-xs text-slate">{s.label}</div>
          <div className="text-xl text-ink mt-0.5">{s.value}</div>
        </div>
      ))}
    </div>
  );
}
