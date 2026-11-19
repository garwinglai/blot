"use client";

/** The box every Recommendations card sits in. History cards sit a shade quieter. */
export function MoveCard({ children, muted = false }) {
  return <div className={`rounded-xl border border-slate/12 px-4 py-3.5 ${muted ? "bg-card/60" : "bg-card"}`}>{children}</div>;
}

/**
 * One live block of the drawer (Actions, Questions): a heading, optional controls on its right,
 * and a single column of cards. `section` is what the drawer's nav scrolls to. Every block after
 * the first sits under a rule, the same as Completed below it.
 */
export default function MoveSection({ title, section, first = true, controls = null, children }) {
  return (
    <div data-section={section} className={first ? "" : "mt-6 border-t border-slate/10 pt-4"}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate">{title}</h3>
        {controls}
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}
