import { XMarkIcon } from "@heroicons/react/24/outline";
import ColumnLabel from "./ColumnLabel";
import ColumnPayoff from "./ColumnPayoff";

// The "without Blot" half: a browser with four tabs open and three questions in
// it that none of them answer.
//
// The window is one object, not two stacked blocks, and that is deliberate on
// both counts. Visually it gives the column a single silhouette to compete with
// the single card on the other side. Semantically it is where these questions
// actually happen: the tabs are what you have open and the questions are what
// you keep typing into the bar at 11pm, so putting them inside the same frame is
// the literal truth rather than a metaphor.
//
// ⚠️ HIERARCHY. Everything here used to be set at roughly one weight, with nine
// separate "+2 hrs" annotations competing on a column whose entire job is to
// deliver ONE number. The times are gone; the column now reads in three steps
// and only three — label, window, total.
export default function BeforeColumn({
  label,
  tabs,
  questions,
  total,
  note,
  verdict,
}) {
  return (
    // flex-col purely so the payoff can be re-ordered on a phone. The label has
    // no order class, so it keeps the default 0 and stays first at every width.
    <div className="flex flex-col">
      <ColumnLabel>{label}</ColumnLabel>

      <ColumnPayoff
        total={total}
        note={note}
        verdict={verdict}
        className="order-2 lg:order-3"
      />

      <div className="order-3 mt-8 overflow-hidden rounded-xl border border-ink/10 shadow-sm shadow-ink/5 lg:order-2 lg:mt-4">
        {/* The tab strip. What makes this read as Chrome rather than as a row of
            chips is the relationship between three tones: a recessed bar, tabs
            sitting ON it, and the ACTIVE tab in the same colour as the page
            below so the two merge into one shape. Take away the active tab and
            it collapses back into chips.

            Four across at EVERY width, equal widths, one row — which is what a
            browser actually looks like. Two-across was a concession to titles
            like "Are my ads ok?" and site names do not need it.

            Tighter horizontal padding on a phone. At 390px each tab gets 79px
            total and every pixel of padding comes straight out of the label, so
            px-1.5 there and the roomier px-2.5 from sm. */}
        <div className="grid grid-cols-4 gap-1 bg-ink/[0.06] px-1.5 pt-1.5">
          {tabs.map((tab, i) => (
            <div
              key={tab.title}
              className={`flex min-w-0 items-center gap-1.5 rounded-t-lg px-1.5 py-2 sm:px-2.5 ${
                i === 0 ? "bg-white" : "bg-white/45"
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: tab.dot }}
              />
              <span className="truncate text-[11px] font-medium text-slate">
                {tab.title}
              </span>
              {/* The close button is the single most tab-shaped detail there is.
                  Hidden on a phone, where the width is better spent on the
                  title. */}
              <XMarkIcon className="ml-auto hidden h-3 w-3 shrink-0 text-slate/40 sm:block" />
            </div>
          ))}
        </div>

        {/* The page itself: what you are still asking, inside the browser you
            have been asking it in. */}
        <ul className="divide-y divide-ink/10 bg-white px-4">
          {questions.map((question) => (
            <li key={question} className="py-3 text-[15px] text-ink/80">
              {question}
            </li>
          ))}
        </ul>
      </div>

    </div>
  );
}
