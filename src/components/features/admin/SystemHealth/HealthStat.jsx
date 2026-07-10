// One health metric: a label, a big value, a supporting line, and a status tint.
// tone: "good" (sage), "warn" (apricot), or "neutral" (slate).
const TONE = {
  good: "text-sage",
  warn: "text-apricot",
  neutral: "text-ink",
};

export default function HealthStat({ label, value, detail, tone = "neutral" }) {
  return (
    <div className="rounded-2xl border border-slate/20 bg-paper/70 p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-slate/60">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${TONE[tone] || TONE.neutral}`}>{value}</p>
      {detail && <p className="mt-1 text-sm text-slate">{detail}</p>}
    </div>
  );
}
