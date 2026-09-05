import { APPLY } from "@/content/apply";

/** One side of the trade. Both sides render through this, which is the point. */
function TradeColumn({ title, items }) {
  return (
    <div>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate">{title}</h2>
      <dl className="mt-5 space-y-6">
        {items.map((item) => (
          <div key={item.title}>
            <dt className="text-[15px] font-semibold leading-snug text-ink">{item.title}</dt>
            <dd className="mt-1.5 text-[15px] leading-relaxed text-slate">{item.body}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The trade: what they get, next to what we ask for.
 *
 * ⚠️ ONE COMPONENT RENDERS BOTH COLUMNS, AND THAT IS A CONTENT DECISION WEARING
 * A CODE DECISION'S CLOTHES. Identical type, identical spacing, identical weight
 * on both sides is what makes the page read as an exchange between two parties
 * rather than an offer with terms buried under it. The moment "What we ask" gets
 * smaller text or a muted colour, this page becomes the thing it is trying not to
 * be, and the reader it is written for spots that instantly.
 *
 * ⚠️ THE GRID IS A SEAM, NOT A CARD EACH. A vertical rule between two columns of
 * plain text says "these two things are being weighed"; two bordered boxes say
 * "here are two features". Same information, opposite argument.
 */
export default function ApplyTrade() {
  return (
    <section className="border-t border-silver/25 py-14">
      <div className="grid gap-10 sm:grid-cols-2 sm:gap-8">
        <TradeColumn title={APPLY.trade.giveTitle} items={APPLY.trade.give} />

        {/* The rule is horizontal on a phone (where the columns stack) and
            vertical from sm. Without the breakpoint swap it is a line running
            down the left edge of the second column on a 390px screen, which reads
            as a quote block. */}
        <div className="border-t border-silver/25 pt-10 sm:border-l sm:border-t-0 sm:pl-8 sm:pt-0">
          <TradeColumn title={APPLY.trade.askTitle} items={APPLY.trade.ask} />
        </div>
      </div>
    </section>
  );
}
