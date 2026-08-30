/**
 * The four numbers under the proof wall.
 *
 * ⚠️ THESE ARE OUTCOME CLAIMS AND TWO OF THEM ARE ESTIMATES. An earlier pass ran
 * structural facts here instead (5 questions, 2 viewports) precisely to avoid
 * that; the current set is a deliberate call to match the reference design's
 * shape. content/signup.js records which two are anchored to claims the landing
 * page already makes and which two are guesses. Read it before changing a digit,
 * and before this page carries paid traffic.
 *
 * The dividers are between, not around: a rule on the outer edges would box the
 * row off as a widget, and this is the floor of the column, not a card on it.
 */
export default function StatsRow({ stats, compact = false }) {
  // ⚠️ The compact variant drops the dividers as well as the type size. In a
  // 2x2 grid a vertical rule only separates two of the four cells, so it stops
  // reading as structure and starts reading as a stray line.
  if (compact) {
    return (
      <dl className="grid grid-cols-2 gap-x-5 gap-y-2">
        {stats.map((stat) => (
          <div key={stat.value}>
            <dt className="text-[17px] font-bold leading-none tracking-tight text-ink">
              {stat.value}
            </dt>
            <dd className="mt-1 text-[11px] leading-snug text-slate">{stat.label}</dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-8 lg:grid-cols-4 lg:gap-x-0">
      {stats.map((stat, i) => (
        <div
          key={stat.value}
          className={
            i === 0
              ? "lg:pr-6"
              : "lg:border-l lg:border-silver/30 lg:pl-6 lg:pr-6 last:lg:pr-0"
          }
        >
          <dt className="text-[26px] font-bold leading-none tracking-tight text-ink">
            {stat.value}
          </dt>
          <dd className="mt-2 text-[13px] leading-snug text-slate">{stat.label}</dd>
        </div>
      ))}
    </dl>
  );
}
