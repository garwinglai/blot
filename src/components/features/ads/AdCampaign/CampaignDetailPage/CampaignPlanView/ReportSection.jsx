/**
 * One section of the plan: a plain name, at most one line saying how to read it,
 * then the rows.
 *
 * ⚠️ The note is one short line or nothing. The old page opened every section with a
 * paragraph arguing for it, which left more commentary on the page than plan. If a
 * section needs a paragraph to be understood, the table under it is wrong.
 */
export default function ReportSection({ heading, count = null, note = null, children }) {
  return (
    <section className="mt-8 border-t border-silver/40 pt-7">
      <h2 className="flex items-baseline gap-2 text-[15px] font-semibold leading-snug tracking-[-0.005em] text-ink">
        {heading}
        {count != null && <span className="text-[12px] font-medium tabular-nums text-slate">{count}</span>}
      </h2>
      {note && <p className="mt-1 max-w-[64ch] text-[13px] leading-relaxed text-slate">{note}</p>}
      {children}
    </section>
  );
}
