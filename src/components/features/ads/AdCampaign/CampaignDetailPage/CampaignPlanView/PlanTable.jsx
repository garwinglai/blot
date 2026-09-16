/**
 * The one table on the Campaign Plan page. Every section that lists rows (checkpoints,
 * angles, benchmarks, checks) uses it, so their headers, rules and cell spacing match.
 *
 * ⚠️ It scrolls sideways rather than squeezing. The panel is drag-resizable, and three
 * columns of sentences crushed under ~32rem wrap a word per line. `minWidth` is per
 * table because a numbers table stays readable narrower than a table of sentences.
 */
export const CELL = "py-2.5 pr-4 align-top last:pr-0";
export const MUTED = "text-slate";

export default function PlanTable({ head, children, minWidth = "32rem" }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-collapse text-[13.5px] leading-snug text-ink" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-silver/70">
            {head.map((h) => (
              <th
                key={h.label}
                scope="col"
                className={`pb-2 pr-4 text-left text-[11.5px] font-medium uppercase tracking-[0.04em] text-slate whitespace-nowrap last:pr-0 ${h.className || ""}`}
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-silver/35 [&>tr:last-child]:border-0">
          {children}
        </tbody>
      </table>
    </div>
  );
}
