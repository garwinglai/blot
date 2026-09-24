import { T_LABEL, T_ROW, T_SUB, RULE } from "./planType";

/**
 * One row of any list on this page: a label at the left, the words in the middle, a figure at
 * the right.
 *
 * ⚠️ IT EXISTS BECAUSE FOUR LISTS HAD FOUR SHAPES. The angles sat in a filled card with its own
 * dividers, the gameplan used coloured bullet dots, the recommendations used filled pills in two
 * colours, and the funnel was a table. Four ways of saying "here is a list of things", on one
 * page, none of which lined up with any other. They share this now, so a new list cannot invent
 * a fifth.
 *
 * The label is optional and the trailing figure is optional; the hairline is not. Rules rather
 * than fills, because a fill makes a list an object and there are five lists here.
 */
export default function PlanRow({ label, labelClass = "", children, trailing = null }) {
  return (
    <div className={`flex gap-4 border-t py-3 first:border-t-0 first:pt-0 ${RULE}`}>
      {label && <span className={`w-[7rem] shrink-0 pt-px ${T_LABEL} ${labelClass}`}>{label}</span>}
      <div className={`min-w-0 flex-1 ${T_ROW}`}>{children}</div>
      {trailing && <span className={`shrink-0 whitespace-nowrap tabular-nums ${T_SUB}`}>{trailing}</span>}
    </div>
  );
}
