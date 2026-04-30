"use client";

// Renders the restraint[] array — what Blot is intentionally not doing
// and why. Per master Section 16 call site #2, the `reason` is LLM-
// generated cosmetic text. revisit_at structure varies (metric/threshold
// or empty {}); render only when populated.
function describeRevisit(revisit) {
  if (!revisit || typeof revisit !== "object") return null;
  const { metric, threshold } = revisit;
  if (metric && threshold != null) {
    if (metric.includes("budget_cents") && typeof threshold === "number") {
      return `Revisits at $${Math.round(threshold / 100).toLocaleString()}/day.`;
    }
    return `Revisits when ${metric} reaches ${threshold}.`;
  }
  return null;
}

const NOT_DOING_LABEL = {
  parallel_ad_set_angle_testing: "Splitting angles into parallel ad sets",
  lal_experimentation: "Lookalike audience experiments",
};

export default function RestraintList({ restraint }) {
  if (!Array.isArray(restraint) || restraint.length === 0) return null;
  return (
    <ul className="space-y-2">
      {restraint.map((r, i) => {
        const title = NOT_DOING_LABEL[r.not_doing] || r.not_doing;
        const revisit = describeRevisit(r.revisit_at);
        return (
          <li key={i} className="rounded-md border border-slate/10 bg-paper px-3 py-2">
            <p className="text-[13px] font-medium text-ink">{title}</p>
            {r.reason && (
              <p className="text-[12px] text-ink/65 mt-0.5 leading-relaxed">{r.reason}</p>
            )}
            {revisit && <p className="text-[11px] text-slate/65 mt-0.5">{revisit}</p>}
          </li>
        );
      })}
    </ul>
  );
}
