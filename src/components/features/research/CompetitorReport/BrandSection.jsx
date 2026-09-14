"use client";

import { mediaMixPills } from "@/lib/ads/research/groupByAdvertiser";
import { durabilityFacts } from "@/lib/ads/research/competitorStats";
import CompetitorAdTile from "./CompetitorAdTile";

/**
 * One rival: who they are, how they buy, and their longest-running ads.
 *
 * The media mix is a strategy read, not decoration. "Six ads, all video" and
 * "six ads, all catalog carousels" are different competitors, and the mix is one
 * of the few things the Ad Library gives away, with no spend or click-through.
 *
 * One line of identity, one line of facts, drawn as plain dot-separated text
 * rather than pills.
 *
 * The index number tells near-identical sections apart while scrolling.
 */
export default function BrandSection({ brand, index, divided, id }) {
  // Domain and mix on one line: both are small facts about the same brand.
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

        {/* A second line for durability: "how long does their work survive" is a
            different question from who they are and how they buy.

            The median matters here: "longest 8mo" says a concept survived, "half
            under 11d" says how fast they cycle everything else. */}
        {durability.length > 0 && (
          <p className="mt-0.5 pl-[22px] text-[12px] tabular-nums text-slate">
            {durability.join("  ·  ")}
          </p>
        )}
      </header>

      {/* No ads is a finding, not an empty grid. A brand only reaches this section
          with no ads when the owner named it, and "they have stopped advertising
          in this market" is useful to know. */}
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
