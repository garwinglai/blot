"use client";

import { mediaMixPills } from "@/lib/ads/research/groupByAdvertiser";
import { durabilityFacts } from "@/lib/ads/research/competitorStats";
import CompetitorAdTile from "./CompetitorAdTile";

/**
 * One rival: who they are, how they buy, and their longest-running ads.
 *
 * ⚠️ THE MIX IS A STRATEGY READ, NOT DECORATION. "Six ads, all video" and "six
 * ads, all catalog carousels" are two different competitors needing two
 * different answers, and the mix is one of the very few things the Ad Library
 * gives away for free — no spend, no impressions, no click-through. How somebody
 * buys is most of what can honestly be known about how they buy.
 *
 * ⚠️ ONE LINE OF IDENTITY, ONE LINE OF FACTS. This was three rows before the ads
 * — name and count, then the domain, then a row of pills — so every brand cost
 * three rows of chrome and the sections read as one grey column. The facts are
 * the same; they are a single dot-separated line at one size.
 *
 * ⚠️ THE MEDIA MIX LOST ITS PILLS ON PURPOSE. Two pill styles on one surface
 * (filled for search terms, outlined for counts) asked the reader to learn a
 * distinction that carries almost no meaning. One pill style survives, on the
 * search terms, where the pill IS the point.
 *
 * ⚠️ THE NUMBER IS NOT DECORATION. Several sections of near-identical shape are
 * hard to hold apart while scrolling; an index says how many there are and where
 * you are without a word of copy.
 */
export default function BrandSection({ brand, index, divided, id }) {
  // Domain and mix on one line: both are small facts about the same brand, and
  // stacking them gave each the weight of a heading.
  const facts = [
    brand.link_domain?.toLowerCase(),
    ...mediaMixPills(brand.ads).map((p) => `${p.count} ${p.label}`),
  ].filter(Boolean);
  const durability = durabilityFacts(brand.stats);

  return (
    <section id={id} className={divided ? "scroll-mt-4 border-t border-silver/20 pt-7" : "scroll-mt-4"}>
      <header className="mb-3">
        <div className="flex items-baseline gap-2.5">
          <span className="shrink-0 text-[13px] font-medium tabular-nums text-slate">{index}</span>
          <h3 className="min-w-0 flex-1 truncate text-[17px] font-semibold leading-tight tracking-tight text-ink">
            {brand.page_name}
          </h3>
          {brand.ad_count > 0 && (
            <span className="shrink-0 text-[12px] text-slate">{brand.ad_count} live</span>
          )}
        </div>

        {facts.length > 0 && (
          <p className="mt-1 pl-[22px] text-[12px] text-slate">{facts.join("  ·  ")}</p>
        )}

        {/* ⚠️ A SECOND LINE, NOT SIX FACTS ON ONE. Identity and format mix answer
            "who is this and how do they buy"; these answer "how long does their
            work survive", which is a different question and the one nobody else
            shows. Run together on one line all six became a grey smear.

            The median is the strategist's number here: "longest 8mo" says a
            concept survived, "half under 11d" says how fast they cycle
            everything else. adStats has computed it from the start and nothing
            ever drew it. */}
        {durability.length > 0 && (
          <p className="mt-0.5 pl-[22px] text-[12px] tabular-nums text-slate">
            {durability.join("  ·  ")}
          </p>
        )}
      </header>

      {/* ⚠️ NO ADS IS A FINDING, NOT AN EMPTY GRID. A brand only reaches this
          section with nothing in it when the owner named it themselves, and
          "they have stopped advertising in this market" is one of the more
          useful things research can tell you — it is why the rival went quiet,
          not a failure to look. Measured on Allbirds: 0 active US ads against 30
          worldwide. Rendering the empty grid instead left a brand heading
          floating over blank space, which reads as broken. */}
      {brand.ads.length === 0 ? (
        <p className="rounded-lg border border-dashed border-silver/30 px-4 py-5 text-[12.5px] leading-relaxed text-slate">
          Not running any ads here right now. Their page exists and has run ads
          before, so this is a brand that has gone quiet rather than one Blot
          could not find.
        </p>
      ) : (
        /* Ad-shaped cards need more room than thumbnails: they carry copy above
           the creative and a destination under it. Container-queried, because
           both surfaces that draw this sit beside a column the reader can resize. */
        <div className="grid grid-cols-1 gap-3 @[26rem]:grid-cols-2 @[46rem]:grid-cols-3">
          {brand.ads.map((ad) => (
            <CompetitorAdTile key={ad.id || ad.creative_thumb_url} ad={ad} />
          ))}
        </div>
      )}
    </section>
  );
}
