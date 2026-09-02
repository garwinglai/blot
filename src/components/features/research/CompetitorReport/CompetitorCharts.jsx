"use client";

import { formatHeadline } from "@/lib/ads/research/competitorStats";
import SlateChart from "./SlateChart";

/**
 * The competitive set in three numbers, one chart and one sentence.
 *
 * ⚠️ THIS WAS THREE CHARTS AND IT WAS UNREADABLE. Each sat in its own bordered
 * card with a title, a hint line, a legend and a three-line paragraph from Blot,
 * so a tab whose job is "who else advertises here" opened with nine lines of
 * grey prose and three sets of chrome. Two of the three did not earn it:
 *
 *   The longest-runners chart plotted the same ads the brand sections below
 *   already list, with their run lengths already on them. A second drawing of
 *   the content directly underneath it.
 *
 *   The format chart drew one segment at 100% on the first real business,
 *   because that category runs nothing but statics. A bar of one value is a stat
 *   wearing a chart's chrome — it is a phrase now, see formatHeadline.
 *
 * What survives is the one comparison the page cannot make any other way: how
 * big each rival's slate is and how much of it is proven.
 *
 * ⚠️ ONE READ, NOT ONE PER CHART. Three sentences of model prose above three
 * charts was most of the crowding, and they repeated each other because they
 * were describing one set of facts from three angles.
 *
 * ⚠️ IT RENDERS NOTHING WITHOUT `market`. Leads analysed before the stats
 * existed have brands and ads but no computed numbers, and a chart guessing them
 * from the five ads on display would undercount every rival's slate.
 */
export default function CompetitorCharts({ competitors }) {
  const market = competitors?.market;
  const brands = competitors?.brands || [];
  if (!market || !brands.length) return null;

  const format = formatHeadline(market);
  const stats = [
    { value: market.live, label: `live ads across ${market.brands}` },
    { value: market.durability.proven, label: "running past 90 days" },
    format && { value: format.value, label: format.detail },
  ].filter(Boolean);

  return (
    <section className="rounded-xl border border-silver/20 bg-card p-5">
      {/* ⚠️ THE NUMBERS ARE THE HEADER. They were three legends and three
          captions ago; as a row they are read in one pass and cost four lines
          instead of twelve. */}
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        {stats.map((s) => (
          <div key={s.label}>
            <div className="text-[19px] font-semibold leading-none tracking-tight tabular-nums text-ink">
              {s.value}
            </div>
            <div className="mt-1 text-[11.5px] leading-tight text-slate">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 border-t border-silver/15 pt-4">
        <SlateChart brands={brands} />
      </div>

      {competitors.read && (
        <p className="mt-4 border-t border-silver/15 pt-3.5 text-[12.5px] leading-relaxed text-slate">
          {competitors.read}
        </p>
      )}
    </section>
  );
}
