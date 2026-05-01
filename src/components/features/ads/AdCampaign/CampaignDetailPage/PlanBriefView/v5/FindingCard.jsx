"use client";

// Single finding card. Renders the branch verdict plus its recommended
// actions. Severity drives the accent color — critical = apricot, warn =
// slate, info = plum (master §10 severity scale).
const SEVERITY_STYLE = {
  critical: "border-apricot/30 bg-apricot/8",
  warn: "border-slate/20 bg-paper",
  info: "border-plum/20 bg-plum/5",
};

const SEVERITY_LABEL = {
  critical: "Critical",
  warn: "Warning",
  info: "Info",
};

export default function FindingCard({ finding }) {
  if (!finding) return null;
  const style = SEVERITY_STYLE[finding.severity] || SEVERITY_STYLE.warn;
  const label = SEVERITY_LABEL[finding.severity] || finding.severity;
  const recs = finding.recommendations || [];

  return (
    <article className={`rounded-xl border ${style} px-4 py-3 space-y-2`}>
      <header className="flex items-start justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-ink leading-snug">
          {finding.finding?.title || finding.branch_id}
        </h3>
        <span className="text-[11px] font-medium uppercase tracking-wide text-ink/55 shrink-0">
          {label}
        </span>
      </header>
      {finding.finding?.summary && (
        <p className="text-[12px] text-ink/75 leading-relaxed">{finding.finding.summary}</p>
      )}
      {finding.trigger_rule && (
        <p className="text-[11px] text-ink/45 italic">Trigger: {finding.trigger_rule}</p>
      )}
      {recs.length > 0 && (
        <ul className="text-[12px] text-ink/75 space-y-1 pl-3 border-l border-slate/15">
          {recs.map((r, i) => (
            <li key={`${r.action_type}-${i}`}>
              <span className="font-medium text-ink">{r.action_type}</span>
              {r.reasoning && <span className="text-ink/65"> — {r.reasoning}</span>}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
