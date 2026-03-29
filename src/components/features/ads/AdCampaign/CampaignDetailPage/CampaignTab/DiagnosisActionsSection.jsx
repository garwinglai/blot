"use client";

import DiagnosisCard from "./DiagnosisCard";
import ActionCard from "./ActionCard";

export default function DiagnosisActionsSection({ diagnoses = [], actions = [], onStatusChange }) {
  const hasDiagnoses = diagnoses.length > 0;
  const hasActions = actions.length > 0;

  if (!hasDiagnoses && !hasActions) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Actions</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-6 text-center text-sm text-slate">
          No actions needed — all signals healthy
        </div>
      </section>
    );
  }

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Actions</h2>
      <div className="space-y-3">
        {hasActions && actions.map((a) => (
          <ActionCard key={a.id} action={a} onStatusChange={onStatusChange} />
        ))}
        {hasDiagnoses && (
          <>
            {hasActions && <div className="border-t border-slate/10 my-2" />}
            <p className="text-xs font-medium text-slate/60 uppercase tracking-wide">Active issues</p>
            {diagnoses.map((d) => (
              <DiagnosisCard key={d.id || d.rule_key} diagnosis={d} />
            ))}
          </>
        )}
      </div>
    </section>
  );
}
