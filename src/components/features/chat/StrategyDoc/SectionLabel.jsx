/**
 * A section's name in the strategy: an eyebrow on a hairline rule, not a heading.
 *
 * The document reads as a brief, so structure comes from type and rules rather than from
 * boxes. One accent, used only here and on the chart.
 */
export default function SectionLabel({ text }) {
  if (!text) return null;
  return (
    <div className="mt-5 border-t border-plum/25 pt-2 text-[11px] font-semibold uppercase tracking-[0.09em] text-plum">
      {text}
    </div>
  );
}
