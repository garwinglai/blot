import PlanTable, { CELL, MUTED } from "./PlanTable";

/**
 * The angles being tested: the name, the line the ad leads with, and the reason
 * someone buys.
 *
 * ⚠️ The buyer reason matters more than the hook. It's the actual hypothesis under
 * each ad, and the thing the owner is best placed to tell us we have wrong, so it
 * keeps its own column rather than a footnote under the hook.
 */
export default function AnglesTested({ angles }) {
  if (!angles?.length) return null;
  return (
    <PlanTable
      head={[{ label: "Angle", className: "w-[24%]" }, { label: "Hook", className: "w-[38%]" }, { label: "Why they buy" }]}
      minWidth="36rem"
    >
      {angles.map((a) => (
        <tr key={a.label}>
          <td className={`${CELL} font-medium`}>{a.label}</td>
          <td className={CELL}>{a.hook ? `“${a.hook}”` : ""}</td>
          <td className={`${CELL} ${MUTED}`}>{a.buyerReason || ""}</td>
        </tr>
      ))}
    </PlanTable>
  );
}

/** Who the ads are written for, said as a person in a situation. */
export function audienceNote(audience) {
  return audience?.plain ? `Written for ${audience.plain}.` : null;
}
