"use client";

// Placeholder above FunnelChart per master Section 20 — the findings +
// recommendations queue lives here. Phase F populates it with cluster
// cards, conflict cards, and lifecycle states. Phase C ships the
// container with one short empty-state line per master Section 26.
export default function FindingsQueueEmpty() {
  return (
    <div className="rounded-xl border border-slate/15 border-dashed bg-paper px-4 py-3">
      <p className="text-[12px] text-ink/65 leading-relaxed">
        No findings yet. Blot will surface them once your campaign runs.
      </p>
    </div>
  );
}
