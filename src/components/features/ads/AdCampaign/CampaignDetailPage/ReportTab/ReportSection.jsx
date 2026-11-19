/**
 * One section of the report, with the one header style every section shares.
 *
 * ⚠️ THE HIERARCHY IS THREE SIZES AND NO MORE. Section title (16px, ruled off), sub-heading
 * (13px semibold), body (13px). Before this each block picked its own heading size (13px, 14px,
 * 13px uppercase), so the page read as one long run of text with no place for the eye to land.
 * `aside` rides the title's right edge for a short label that belongs to the whole section.
 */
// `read` is Blot's one-line judgment of this block (the glance lines), shown before its numbers.
// A plain `note` explains the block itself and steps aside when Blot's read is there.
export default function ReportSection({ title, note, read, aside, first = false, children }) {
  return (
    <section className={first ? "" : "mt-9 border-t border-silver/50 pt-6"}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h2 className="text-[16px] font-semibold tracking-tight text-ink">{title}</h2>
        {aside}
      </div>
      {read ? (
        <p className="mt-1.5 max-w-[68ch] text-[13.5px] leading-relaxed text-ink/85">{read}</p>
      ) : (
        note && <p className="mt-1 text-[12.5px] leading-relaxed text-slate">{note}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}
