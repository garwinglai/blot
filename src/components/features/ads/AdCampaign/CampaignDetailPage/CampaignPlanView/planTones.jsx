/**
 * The page's colour code, in one place so the timeline bar, its table and the
 * monitoring dots cannot drift apart.
 *
 * Phases move from grape to plum to sage: testing, reading, backing what worked.
 * ⚠️ Grape does not flip, and on the dark ground it sits almost level with the
 * brightened plum beside it, so dark mode takes a dimmed plum for the test phase.
 *
 * Monitoring dots use the semantic accents by how bad a trip is: apricot when the
 * campaign is not running, amber when money is going wrong, grape for creative.
 * Written as whole class strings, because Tailwind cannot see assembled ones.
 */
export const PHASE_TONE = {
  test: "bg-grape dark:bg-plum/45",
  read: "bg-plum",
  scale: "bg-sage",
};

export const CATEGORY = {
  delivery: { label: "Delivery", tone: "bg-apricot" },
  spend: { label: "Spend", tone: "bg-amber" },
  creative: { label: "Creative", tone: "bg-grape" },
  schedule: { label: "Schedule", tone: "bg-silver" },
};

/** A small square in a phase's colour, for a legend or a table row. */
export function PhaseSwatch({ phase }) {
  return <span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-[2px] ${PHASE_TONE[phase] || PHASE_TONE.read}`} />;
}
