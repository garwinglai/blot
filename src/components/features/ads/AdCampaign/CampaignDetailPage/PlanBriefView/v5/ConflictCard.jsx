"use client";

// Conflict card — master §13: "Surfaces both options with reasoning per
// option. No Blot recommendation between them. User picks." Stack-vertical
// per spec ("UI renders conflict cards stack-vertical (not side-by-side)").
// Each option carries pro / con / expected_outcome_if_taken from the
// conflict_finding shape master §13 verbatim.
const TYPE_LABEL = {
  recommendation_conflict: "Conflicting recommendations",
  scale_vs_funnel_failure: "Scale signal vs funnel failure",
  kill_vs_recent_user_action: "Kill signal vs recent user action",
  drift_vs_active_scale: "Input drift vs active scale",
  multi_stage_no_chain: "Multiple stages without consequence chain",
};

export default function ConflictCard({ conflict }) {
  if (!conflict) return null;
  const options = conflict.competing_recommendations || [];

  return (
    <article className="rounded-xl border border-apricot/30 bg-apricot/8 px-4 py-3 space-y-3">
      <header className="flex items-start justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-ink leading-snug">
          {TYPE_LABEL[conflict.type] || "Conflict"}
        </h3>
        <span className="text-[11px] font-medium uppercase tracking-wide text-ink/55 shrink-0">
          You decide
        </span>
      </header>
      {conflict.summary && (
        <p className="text-[12px] text-ink/75 leading-relaxed">{conflict.summary}</p>
      )}
      <div className="space-y-2">
        {options.map((opt, i) => (
          <ConflictOption key={`${opt.action}-${i}`} option={opt} />
        ))}
      </div>
    </article>
  );
}

function ConflictOption({ option }) {
  return (
    <div className="rounded-lg border border-slate/15 bg-paper px-3 py-2 space-y-1">
      <p className="text-[12px] font-medium text-ink">{option.action}</p>
      {option.pro && (
        <p className="text-[11px] text-ink/75"><span className="text-ink/55">Pro: </span>{option.pro}</p>
      )}
      {option.con && (
        <p className="text-[11px] text-ink/75"><span className="text-ink/55">Con: </span>{option.con}</p>
      )}
      {option.expected_outcome_if_taken && (
        <p className="text-[11px] text-ink/65 italic">{option.expected_outcome_if_taken}</p>
      )}
    </div>
  );
}
