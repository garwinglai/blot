import PlanRow from "./PlanRow";

/**
 * The angles being tested, and nothing else.
 *
 * ⚠️ THE HOOK AND THE BUYER REASON LEFT THIS LIST ON PURPOSE. Three columns of sentences turned
 * the one scannable block on the page into the densest one, and an owner reading a plan is
 * checking WHICH arguments are being tried, not re-reading the copy of each.
 *
 * ⚠️ NO CARD. It was the only filled box on the page, which made a list of two lines read as an
 * object. Rules, like every other list here.
 */
export default function AnglesTested({ angles }) {
  if (!angles?.length) return null;
  return (
    <div>
      {angles.map((a, i) => (
        <PlanRow
          key={a.label}
          label={`Angle ${i + 1}`}
          trailing={a.adCount > 0 ? `${a.adCount} ad${a.adCount === 1 ? "" : "s"}` : null}
        >
          {a.label}
        </PlanRow>
      ))}
    </div>
  );
}

/** Who the ads are written for, said as a person in a situation. */
export function audienceNote(audience) {
  return audience?.plain ? `Written for ${audience.plain}.` : null;
}
