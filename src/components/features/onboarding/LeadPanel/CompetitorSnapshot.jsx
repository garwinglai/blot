"use client";

/**
 * Blot's read of the competitive set, given away before signup.
 *
 * ⚠️ THIS IS THE ONE PLACE ON THE PAGE BLOT SHOWS ITS JUDGMENT FOR FREE, AND
 * THAT IS DELIBERATE. Everything else Blot writes here is walled, correctly —
 * but a stranger deciding whether this thing can think has to see it think at
 * least once, and a page that withholds every opinion reads as a scraper with a
 * paywall. The snapshot is observation about ads the reader can go and check;
 * the instruction that follows it, what to do about all this, is what the signup
 * buys. See leadStore.toPublicCompetitors for where that line is enforced.
 *
 * ⚠️ EVERY POINT IS CHECKABLE AGAINST THE ADS ABOVE IT, which is why the prompt
 * forbids spend, impressions and click-through. Meta publishes none of them, so
 * a card reading "£40k/month" would be a fabrication this exact reader is
 * equipped to catch — and catching it would cost the whole page its credibility,
 * including the parts that are true.
 *
 * ⚠️ THE NUMBER IS OPTIONAL BECAUSE THE BEST POINT OFTEN HAS NONE. "This one has
 * gone dark on paid social" is a finding with no figure attached, and forcing a
 * metric onto it would mean inventing one. Cards without a number carry their
 * label at full size instead of a blank slot.
 */
export default function CompetitorSnapshot({ points = [] }) {
  if (!points.length) return null;

  return (
    /**
     * ⚠️ A TINTED PANEL, BECAUSE THIS IS THE ONE SECTION THAT IS BLOT TALKING.
     * Everything above it is scraped evidence rendered on the page ground —
     * competitor names, competitor ads, competitor copy. This is judgment about
     * that evidence, and on a flat dark column at the same value as everything
     * else it read as a fourth competitor rather than as a conclusion.
     *
     * Plum at 5%, the app's own accent, rather than a new colour: enough to
     * separate a voice from a data dump, not enough to become a coloured box.
     */
    <section className="rounded-xl border border-plum/15 bg-plum/[0.05] p-5">
      <h3 className="text-[15px] font-semibold leading-tight text-ink">
        Blot&apos;s competitor snapshot
      </h3>
      <p className="mt-1 mb-4 text-[13px] leading-relaxed text-slate">
        What the ads above say about how they buy.
      </p>

      <div className="grid grid-cols-1 gap-2.5 @[30rem]:grid-cols-2 @[52rem]:grid-cols-3">
        {points.map((p, i) => (
          <article
            key={i}
            className="flex min-w-0 flex-col rounded-lg border border-silver/25 bg-raised p-3.5"
          >
            {p.metric ? (
              <>
                {/* ⚠️ THE NUMBER IS THE ONLY THING ON THIS TAB ALLOWED TO SHOUT.
                    Nothing else is a figure, so size alone marks it without a
                    colour, and tabular-nums stops a row of cards jittering when
                    one reads "6" and the next "131 days". */}
                <span className="text-[24px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                  {p.metric}
                </span>
                <span className="mt-2 text-[11.5px] font-medium uppercase tracking-wide text-slate">
                  {p.label}
                </span>
              </>
            ) : (
              <span className="text-[13.5px] font-semibold leading-snug text-ink">{p.label}</span>
            )}

            {p.read && (
              <p className="mt-2.5 text-[12.5px] leading-relaxed text-slate">{p.read}</p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
