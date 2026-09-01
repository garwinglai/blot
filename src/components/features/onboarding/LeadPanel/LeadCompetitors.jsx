"use client";

import { LockClosedIcon } from "@heroicons/react/24/outline";
import { mediaMixPills } from "@/lib/ads/research/groupByAdvertiser";
import LeadCompetitorAd from "./LeadCompetitorAd";
import CompetitorCharts from "./CompetitorCharts";

/**
 * Three competitors, how they buy, their longest-running ads, and Blot's read.
 *
 * ⚠️ THE ADS AND THE SNAPSHOT ARE FREE. THE RECOMMENDATIONS ARE NOT. Every ad
 * here is a public Ad Library entry the visitor could look up themselves, and
 * the snapshot is observation about ads they can go and check — giving both away
 * costs nothing and is the only demonstration on this page that Blot has
 * judgment rather than an API key. What is walled is the instruction: what THIS
 * business should do about it. leadStore.toPublicCompetitors draws that line
 * server-side, so nothing here can leak it by accident.
 *
 * ⚠️ NOT META'S OFFICIAL API. `ads_archive` structurally excludes US commercial
 * ads, so this is the public Ad Library website via ScrapeCreators — the same
 * source the signed-in Research panel reads, so the two never disagree.
 */
export default function LeadCompetitors({ competitors, businessName, onUnlock }) {
  const brands = competitors?.brands || [];
  // `keywords` is the list; `keyword` is what rows written before the search
  // took several terms carry.
  const terms = competitors?.keywords?.length
    ? competitors.keywords
    : [competitors?.keyword].filter(Boolean);
  if (!brands.length) return null;

  const locked = competitors?.locked_winners || 0;

  return (
    <div className="h-full min-h-0 space-y-7 overflow-y-auto pr-2 pb-16">
      {/**
        * ⚠️ THE SEARCH TERMS ARE THE HEADER NOW. This opened with four stacked
        * paragraphs — a claim, a caveat, the chips, and a note — so the first
        * thing on a tab about competitors was a wall of 13px grey text, and the
        * ads started below the fold. "Brands advertising what you sell" was the
        * worst of them: the tab is called Competitors and the sections below say
        * it better than a sentence can.
        *
        * What survives is what a reader cannot deduce: what Blot searched, and
        * that they can search differently later.
        */}
      <header>
        {terms.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12.5px] text-slate">Searched</span>
            {terms.map((t) => (
              <span
                key={t}
                className="rounded-full bg-ink/[0.07] px-2.5 py-1 text-[12.5px] font-medium leading-none text-ink"
              >
                {t}
              </span>
            ))}
          </div>
        )}
        <p className="mt-2 text-[12.5px] leading-relaxed text-slate">
          A quick first pass. After signup you can search any keyword or name a competitor.
          Longest-running ads first, because Meta publishes no spend or click-through.
        </p>
      </header>

      {/* ⚠️ A RULE BETWEEN SECTIONS, NOT MORE SPACE. Three brands each carrying a
          header, pills and a row of ad cards ran together as one column — the
          gap that separates a brand from its own ads is not much smaller than
          the gap that separated two brands. A line is unambiguous at any
          spacing. */}
      {brands.map((brand, i) => (
        <BrandSection
          key={brand.page_id || brand.page_name}
          brand={brand}
          index={i + 1}
          divided={i > 0}
        />
      ))}

      {/* ⚠️ THE VERDICT COMES AFTER THE EVIDENCE, NOT BEFORE IT. This sat at the
          top for a while on the "summary before detail" argument, which is right
          for a dashboard and wrong here: this tab is not scanned, it is read
          once, by a stranger deciding whether we can be trusted. Numbers about
          ads they have not seen yet are a claim; the same numbers under the ads
          are a conclusion they just watched us reach.

          It lands immediately above the locked winners, so the free read and the
          thing signup buys are adjacent — the argument, then the ask. */}
      <CompetitorCharts competitors={competitors} />

      {locked > 0 && <WinnersWall count={locked} businessName={businessName} onUnlock={onUnlock} />}
    </div>
  );
}

/**
 * ⚠️ THE MIX PILLS ARE A STRATEGY READ, NOT DECORATION. "Six ads, all video" and
 * "six ads, all catalog carousels" are two different competitors needing two
 * different answers, and the mix is one of the very few things the Ad Library
 * gives away for free — no spend, no impressions, no click-through. How somebody
 * buys is most of what can honestly be known about how they buy.
 */
function BrandSection({ brand, index, divided }) {
  // Domain and mix on one line: both are small facts about the same brand, and
  // stacking them gave each the weight of a heading.
  const facts = [
    brand.link_domain?.toLowerCase(),
    ...mediaMixPills(brand.ads).map((p) => `${p.count} ${p.label}`),
  ].filter(Boolean);

  return (
    <section className={divided ? "border-t border-silver/20 pt-7" : undefined}>
      {/**
        * ⚠️ ONE LINE OF IDENTITY, ONE LINE OF FACTS. This was three rows before
        * the ads — name and count, then the domain, then a row of pills — so
        * every brand cost three rows of chrome and the three sections read as
        * one grey column. The facts are the same; they are now a single
        * dot-separated line at one size.
        *
        * ⚠️ THE MEDIA MIX LOST ITS PILLS ON PURPOSE. Two pill styles on one tab
        * (filled for search terms, outlined for counts) asked the reader to
        * learn a distinction that carries almost no meaning. One pill style
        * survives, on the search terms, where the pill IS the point.
        *
        * ⚠️ THE NUMBER IS NOT DECORATION. Three sections of near-identical shape
        * are hard to hold apart while scrolling; an index says how many there
        * are and where you are without a word of copy.
        */}
      <header className="mb-3">
        <div className="flex items-baseline gap-2.5">
          <span className="shrink-0 text-[13px] font-medium tabular-nums text-slate">{index}</span>
          <h3 className="min-w-0 flex-1 truncate text-[17px] font-semibold leading-tight tracking-tight text-ink">
            {brand.page_name}
          </h3>
          {brand.ad_count > 0 && (
            <span className="shrink-0 text-[12px] text-slate">
              {brand.ad_count} live
            </span>
          )}
        </div>

        {facts.length > 0 && (
          <p className="mt-1 pl-[22px] text-[12px] text-slate">{facts.join("  ·  ")}</p>
        )}
      </header>

      {/* Ad-shaped cards need more room than thumbnails: they carry copy above
          the creative and a destination under it. Container-queried, because
          this panel sits beside a chat column the reader can resize. */}
      <div className="grid grid-cols-1 gap-3 @[26rem]:grid-cols-2 @[46rem]:grid-cols-3">
        {brand.ads.map((ad) => (
          <LeadCompetitorAd key={ad.id || ad.creative_thumb_url} ad={ad} />
        ))}
      </div>
    </section>
  );
}

/**
 * ⚠️ THE COUNT IS REAL AND THE BARS ARE NOT. Same rule as SignupWall: nothing
 * here is a real sentence hidden behind a CSS filter, because a blurred DOM node
 * still hands its text to anyone who opens devtools. The patterns never reach
 * the browser at all. This draws the shape and says how many there are, which is
 * what separates a wall from a bluff.
 */
function WinnersWall({ count, businessName, onUnlock }) {
  return (
    <section className="rounded-xl border border-silver/30 bg-raised p-5">
      <div className="flex items-start gap-2.5">
        <LockClosedIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-[14.5px] font-semibold leading-tight text-ink">
            What {businessName || "your business"} should take from this
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-slate">
            {count} {count === 1 ? "pattern" : "patterns"} from the longest runners, and what to do
            about each.
          </p>
        </div>
      </div>

      {/* Ragged widths on purpose. Bars of equal length read as a loading
          skeleton, which promises the content is about to arrive on its own. */}
      <ul className="mt-4 space-y-3" aria-hidden="true">
        {[["71%", "88%"], ["59%", "76%"], ["80%", "64%"]].slice(0, Math.max(2, Math.min(count, 3))).map((w, i) => (
          <li key={i} className="space-y-1.5">
            <div className="h-3 rounded bg-ink/12" style={{ width: w[0] }} />
            <div className="h-2 rounded bg-ink/7" style={{ width: w[1] }} />
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={onUnlock}
        className="mt-5 w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90"
      >
        Finish signing up to see them
      </button>
    </section>
  );
}
