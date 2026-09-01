"use client";

import ChartCard, { Legend } from "./ChartCard";

/**
 * ⚠️ NOT THE DURABILITY COLOURS. Video is not "good" and static is not "bad" —
 * the right format depends on what a business can actually produce, and lending
 * this chart the sage/amber/apricot ramp would read as a verdict on a choice
 * that has none. These are three neutral steps of the app's own accent, which
 * separate the segments without ranking them.
 */
const FORMATS = [
  { key: "video", label: "Video", className: "bg-plum" },
  { key: "image", label: "Image", className: "bg-grape" },
  { key: "carousel", label: "Carousel", className: "bg-silver" },
];

/**
 * What the category actually buys.
 *
 * ⚠️ ONE BAR FOR THE WHOLE SET, NOT ONE PER BRAND. The question a reader has is
 * "what should I be making", and that is answered by the market, not by whether
 * one rival prefers video. Per-brand mixes are already on each brand's own line
 * below, where they belong.
 */
export default function FormatChart({ market, read }) {
  const formats = market?.formats;
  const total = FORMATS.reduce((n, f) => n + (formats?.[f.key] || 0), 0);
  if (!total) return null;

  const items = FORMATS.map((f) => ({ ...f, count: formats[f.key] || 0 }));
  const lead = items.filter((f) => f.count).sort((a, b) => b.count - a.count)[0];
  const share = Math.round((lead.count / total) * 100);

  return (
    <ChartCard
      title="What the category is making"
      hint={`${total} live ads across ${market.brands} ${market.brands === 1 ? "competitor" : "competitors"}.`}
      read={read}
    >
      <div className="flex h-2.5 gap-px overflow-hidden rounded-full bg-silver/15">
        {items.map(({ key, count, className }) =>
          count ? (
            <span
              key={key}
              className={className}
              style={{ width: `${(count / total) * 100}%` }}
              title={`${count} ${key}`}
            />
          ) : null,
        )}
      </div>

      <Legend items={items} />

      {/* ⚠️ ONLY WHEN A FORMAT ACTUALLY HOLDS THE SET. `dominant` returns null
          under half, and a plurality stated as a verdict would push a reader
          toward a format their rivals have not committed to. */}
      {market.dominant_format && (
        <p className="mt-2.5 text-[12px] text-slate">
          <span className="text-ink">{share}% is {lead.label.toLowerCase()}.</span>{" "}
          That is the format this category has settled on.
        </p>
      )}
    </ChartCard>
  );
}
