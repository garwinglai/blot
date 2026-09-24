import { T_ROW, T_LABEL, T_SUB } from "./planType";

/**
 * The angles being tested, and nothing else.
 *
 * ⚠️ THE HOOK AND THE BUYER REASON LEFT THIS TABLE ON PURPOSE. Three columns of sentences turned
 * the one scannable list on the page into the densest block on it, and the owner reading a plan
 * is checking WHICH arguments are being tried, not re-reading the copy of each. The reasoning
 * still exists on the creative itself, where it is being judged.
 */
export default function AnglesTested({ angles }) {
  if (!angles?.length) return null;
  return (
    <ul className="overflow-hidden rounded-lg bg-card">
      {angles.map((a, i) => (
        <li
          key={a.label}
          className="flex items-center gap-4 border-b border-silver/30 px-5 py-3.5 last:border-b-0"
        >
          <span className={`w-[4.5rem] shrink-0 ${T_LABEL}`}>Angle {i + 1}</span>
          <span className={`min-w-0 flex-1 ${T_ROW}`}>{a.label}</span>
          {a.adCount > 0 && (
            <span className={`shrink-0 tabular-nums ${T_SUB}`}>
              {a.adCount} ad{a.adCount === 1 ? "" : "s"}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Who the ads are written for, said as a person in a situation. */
export function audienceNote(audience) {
  return audience?.plain ? `Written for ${audience.plain}.` : null;
}
