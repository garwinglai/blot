import { T_HEADING, T_NOTE, S_SECTION, S_BLOCK } from "./planType";

/**
 * One section of the plan: a plain name, at most one line saying how to read it, then the rows.
 *
 * ⚠️ The note is one short line or nothing. The old page opened every section with a paragraph
 * arguing for it, which left more commentary on the page than plan. If a section needs a
 * paragraph to be understood, the block under it is wrong.
 *
 * ⚠️ NO RULE ABOVE THE HEADING ANY MORE. Six sections each drawing a hairline turned the page
 * into a stack of boxes; the space does the separating now, which is why S_SECTION is as large
 * as it is. Sizes come from planType so two sections cannot disagree about what a heading is.
 */
export default function ReportSection({ heading, count = null, note = null, children }) {
  return (
    <section className={S_SECTION}>
      <h2 className={`flex items-baseline gap-2 ${T_HEADING}`}>
        {heading}
        {count != null && <span className="text-[12px] font-medium tabular-nums text-slate">{count}</span>}
      </h2>
      {note && <p className={`mt-1.5 max-w-[64ch] ${T_NOTE}`}>{note}</p>}
      <div className={S_BLOCK}>{children}</div>
    </section>
  );
}
