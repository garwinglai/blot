"use client";

import SlateChart from "./SlateChart";
import RunnersChart from "./RunnersChart";
import FormatChart from "./FormatChart";

/**
 * The competitive set read as numbers, above the brands themselves.
 *
 * ⚠️ THIS REPLACED THE SNAPSHOT CARDS, AND THE REASON IS THAT THE CARDS RESTATED
 * ARITHMETIC INSTEAD OF INTERPRETING IT. Six tiles reading "11 — Bounce House
 * Atlanta ads — Bounce House Atlanta has 11 live ads right now" told a reader
 * nothing the section below did not already show, and the number on the tile was
 * a model's transcription of a number we had computed ourselves: a second source
 * of truth, and the likelier one to be wrong. The charts own every figure now.
 * The model owns one sentence over each.
 *
 * ⚠️ SUMMARY BEFORE DETAIL, SO THESE SIT ABOVE THE BRAND SECTIONS. A visitor
 * scrolling a Competitors tab wants the category before the competitors: how
 * much creative is in play, how much of it is proven, what everyone is making.
 * The brands and their ads are the evidence underneath.
 *
 * ⚠️ IT RENDERS NOTHING WITHOUT `market`. Leads analysed before the stats
 * existed have brands and ads but no computed numbers, and a chart guessing them
 * from the five ads on display would undercount every rival's slate by half.
 */
export default function CompetitorCharts({ competitors }) {
  const market = competitors?.market;
  const brands = competitors?.brands || [];
  if (!market || !brands.length) return null;

  // The model is asked for one read per chart and can return them in any order,
  // fewer than three, or none at all. Looking each up by name means a missing
  // one costs its own caption and nothing else.
  const readFor = (chart) =>
    (competitors.reads || []).find((r) => r?.chart === chart)?.read || null;

  return (
    <section className="space-y-3">
      <SlateChart brands={brands} read={readFor("slate")} />
      <RunnersChart brands={brands} read={readFor("runners")} />
      <FormatChart market={market} read={readFor("format")} />
    </section>
  );
}
