// The closing two lines of each column, rendered from ONE component so the two
// sides cannot drift apart.
//
// The parallel is the argument in miniature and it only works if the shapes
// match exactly:
//
//   10+ hours  a week.        10 minutes  in one chat.
//   Still not sure.           Confident running ads.
//
// Same size, same weight, same rhythm, opposite meaning. Set these in two places
// and the first restyle of one silently breaks the comparison, which is why this
// is a component rather than four lines of duplicated markup.
//
// The second line is the one that sells. The hours are a cost and anyone can cut
// a cost; "still not sure" against "confident running ads" is the difference
// between buying time back and buying the certainty you did not have.
//
// ⚠️ THESE FOUR LINES ARE THE LARGEST TYPE IN THE SECTION, ON PURPOSE. They are
// the pain and the relief, and everything else here — the browser, the card, the
// ads, even the section title — exists only to make them believable. They used
// to be set SMALLER than the section heading, which meant the biggest words on
// screen were the ones doing the least selling. Anything added to this section
// must stay below these in size and weight.
//
// ⚠️ 30px, which is a TAD SMALLER THAN THE 32px SECTION TITLE, and that is not a
// contradiction of the paragraph above. These lines dominate on WEIGHT and
// COLOUR, not on size: bold ink against a title set normal-weight at 35% ink.
// Sized up to beat the title as well (42, then 36) they stopped reading as a
// conclusion and started reading as a banner — glaring rather than emphatic.
// Loudness and emphasis are different things and only one of them sells.
//
// ⚠️ ON A PHONE THIS RENDERS ABOVE ITS COLUMN'S CONTENT, not below it — see the
// order-* classes the columns pass in. Stacked, a reader meets one column at a
// time and the number has to arrive before the evidence for it, or they read a
// browser full of questions with no idea what it is costing. Side by side on a
// desktop the two columns are compared at a glance and the number lands better
// as the conclusion, so it stays at the foot there.
//
// The two tones inside the top line are load-bearing: ink for the number,
// slate for the unit. It lets "10+ hours" and "10 minutes" hit first and the
// grammar around them land second, at a glance, from across the room.
export default function ColumnPayoff({ total, note, verdict, className = "" }) {
  return (
    <div className={`mt-6 lg:mt-4 ${className}`}>
      <p className="text-[24px] font-bold leading-none tracking-[-0.02em] text-ink md:text-[30px]">
        {total} <span className="font-normal text-slate">{note}</span>
      </p>
      <p className="mt-2 text-[15px] font-semibold text-ink md:text-[16px]">
        {verdict}
      </p>
    </div>
  );
}
