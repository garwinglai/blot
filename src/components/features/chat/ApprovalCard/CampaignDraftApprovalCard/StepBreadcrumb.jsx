"use client";

const CHEVRON = "›";

export function StepBreadcrumb({ label, value }) {
  if (!value) return null;
  return (
    <nav className="inline-flex items-center gap-1.5 text-[11px] text-slate" aria-label="Breadcrumb">
      <span className="uppercase tracking-wider">{label}</span>
      <span aria-hidden>{CHEVRON}</span>
      <span className="font-medium text-ink">{value}</span>
    </nav>
  );
}

/** Full trail: each step on its own row */
export function ChoicesBreadcrumb({ awarenessLevel, awarenessLabel, selectedIntentLabel }) {
  const hasAwareness = awarenessLabel || awarenessLevel;
  const hasIntent = selectedIntentLabel;
  if (!hasAwareness && !hasIntent) return null;
  return (
    <nav className="flex flex-col gap-1 text-[11px] text-slate" aria-label="Breadcrumb">
      {hasAwareness && (
        <div className="inline-flex items-center gap-1.5">
          <span className="uppercase tracking-wider">Awareness</span>
          <span aria-hidden>{CHEVRON}</span>
          <span className="font-medium text-ink">{awarenessLabel || awarenessLevel}</span>
        </div>
      )}
      {hasIntent && (
        <div className="inline-flex items-center gap-1.5">
          <span className="uppercase tracking-wider">Intent</span>
          <span aria-hidden>{CHEVRON}</span>
          <span className="font-medium text-ink">{selectedIntentLabel}</span>
        </div>
      )}
    </nav>
  );
}
