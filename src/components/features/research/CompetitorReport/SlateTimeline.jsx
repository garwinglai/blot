"use client";

import { axisMarks, PROVEN_DAYS, slateRows } from "@/lib/ads/research/slateScale";

/**
 * Who you are up against, as one picture.
 *
 * ⚠️ THIS REPLACED A STAT ROW, A BAR CHART AND A DURABILITY LEGEND. Those were
 * three pieces of chrome answering one question badly: how big is each rival's
 * slate, and how much of it has survived. A bar per ad on a shared time axis
 * carries slate size (bar count), durability (bar length) and creative cadence
 * (where bars cluster) at once, and cadence was not previously drawable at all.
 *
 * ⚠️ ONE COLOUR, ONE MEANING. Plum marks what has run past ninety days and
 * nothing else. Rivals are told apart by the row they sit on, not by hue, so
 * there is no legend to learn and no palette to keep colourblind-safe.
 *
 * ⚠️ THE LABELS SIT ABOVE THEIR BARS, NOT BESIDE THEM. A left gutter has to be
 * sized for the longest rival name plus a domain plus the term that found it,
 * and the first real run overflowed straight through the bars.
 *
 * ⚠️ AND WHEN NOTHING CROSSES THE RULE, THE RULE SAYS SO. A live run drew five
 * identical 72-day bars under "90 DAYS · PROVEN FROM HERE RIGHT", with forty per
 * cent of the chart shaded for a zone no ad reached. The shading was a promise
 * the data could not keep, and an empty region reads as missing data rather than
 * as the finding it is. The rule stays — it is the scale anchor and the point —
 * and its caption states the fact instead.
 */
const BAR = 20;
const PITCH = 26;
const TICKS = 14;
const HEAD = 42;
const GAP = 26;
const TOP = 24;
const AXIS = 38;
const RIGHT = 58;
const W = 900;
const CH = 6.02; // IBM Plex Mono advance at 10.5px, the label face

export default function SlateTimeline({ brands = [] }) {
  const { span, rows, proven } = slateRows(brands);
  if (!rows.length) return null;

  const plot = W - RIGHT;
  const x = (days) => (days / span) * plot;
  const months = (d) => (d >= 365 ? "over a year" : `${Math.max(1, Math.floor(d / 30))}mo`);

  const heights = rows.map((r) => HEAD + r.bars.length * PITCH + (r.ticks.length ? TICKS : 0));
  const H = TOP + heights.reduce((a, b) => a + b, 0) + GAP * (rows.length - 1) + AXIS;
  const bottom = H - AXIS + 10;

  let y = TOP;
  const groups = rows.map((r, i) => {
    const top = y;
    y += heights[i] + GAP;
    return { r, top };
  });

  return (
    <figure className="m-0">
      <div className="overflow-x-auto pb-1">
        <svg
          viewBox={`0 -12 ${W} ${Math.round(H + 12)}`}
          className="block h-auto w-full min-w-[620px] overflow-visible"
          role="img"
          aria-label="Every competitor ad, measured from today back to the day it launched"
        >
          {/* Everything right of ninety days has survived a full fatigue cycle.
              Unshaded when nothing got there, so the band is never a promise. */}
          {proven > 0 && (
            <rect
              x={x(PROVEN_DAYS)} y={TOP} width={plot - x(PROVEN_DAYS)} height={bottom - TOP}
              fill="var(--color-plum)" opacity="0.05"
            />
          )}
          {axisMarks(span).map((m) => (
            <line
              key={m.days} x1={x(m.days)} y1={TOP} x2={x(m.days)} y2={bottom}
              stroke="var(--color-silver)" strokeWidth="1" strokeDasharray="1 5" opacity="0.5"
            />
          ))}
          <line
            x1={x(PROVEN_DAYS)} y1={TOP - 13} x2={x(PROVEN_DAYS)} y2={bottom}
            stroke={proven > 0 ? "var(--color-plum)" : "var(--color-silver)"}
            strokeWidth="1.5" strokeDasharray="4 4"
          />
          <text
            x={x(PROVEN_DAYS) + 8} y={TOP - 7}
            className={`font-mono text-[9.5px] font-medium tracking-[0.11em] ${
              proven > 0 ? "fill-plum" : "fill-slate"
            }`}
          >
            {proven > 0 ? "90 DAYS · PROVEN FROM HERE RIGHT" : "90 DAYS · NOTHING REACHED HERE"}
          </text>

          <text x="0" y={bottom + 16} className="fill-slate font-mono text-[10px] tracking-[0.06em]">
            today
          </text>
          {axisMarks(span).map((m) => (
            <text
              key={m.days} x={x(m.days)} y={bottom + 16} textAnchor="middle"
              className="fill-slate font-mono text-[10px] tracking-[0.06em]"
            >
              {m.label}
            </text>
          ))}

          {groups.map(({ r, top }) => (
            <g key={r.page_id || r.name}>
              <text x="0" y={top + 12} className="fill-ink text-[13.5px] font-medium">{r.name}</text>
              <text x="0" y={top + 29} className="fill-slate font-mono text-[10.5px]">{r.sub}</text>
              <text
                x={W} y={top + 12} textAnchor="end"
                className="fill-slate font-mono text-[11px] tabular-nums"
              >
                {r.live} live
              </text>

              {r.bars.map((bar, i) => {
                const by = top + HEAD + i * PITCH;
                const w = x(bar.days);
                const inside = bar.label.length * CH + 20 <= w;
                return (
                  <g key={`${bar.label}-${bar.days}`}>
                    <rect
                      x="0" y={by} width={w} height={BAR} rx="5"
                      fill={bar.proven ? "var(--color-plum)" : "none"}
                      stroke={bar.proven ? "none" : "var(--color-silver)"}
                      strokeWidth={bar.proven ? 0 : 1}
                    />
                    <text
                      x={inside ? 10 : w + 10} y={by + BAR / 2 + 3.7}
                      className={`font-mono text-[10.5px] font-medium ${
                        inside && bar.proven ? "fill-on-plum" : "fill-slate"
                      }`}
                    >
                      {bar.label}
                    </text>
                    {/* Only the longest bar carries its run length. A number on
                        every mark is a table pretending to be a chart. */}
                    {i === 0 && (
                      <text
                        x={w + 10 + (inside ? 0 : bar.label.length * CH + 12)}
                        y={by + BAR / 2 + 3.7}
                        className="fill-ink font-mono text-[11px] font-medium tabular-nums"
                      >
                        {months(bar.days)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* The rest of the library: when each launched, and nothing else.
                  Enough to read a burst of four in March without four labels. */}
              {r.ticks.length > 0 && (
                <g>
                  {r.ticks.map((d, i) => (
                    <rect
                      key={`${d}-${i}`} x={x(d)} y={top + HEAD + r.bars.length * PITCH}
                      width="2" height="8" rx="1" fill="var(--color-silver)"
                    />
                  ))}
                  <text
                    x={W} y={top + HEAD + r.bars.length * PITCH + 8}
                    textAnchor="end" className="fill-slate font-mono text-[10px]"
                  >
                    +{r.ticks.length} more
                  </text>
                </g>
              )}
            </g>
          ))}
        </svg>
      </div>
      <figcaption className="mt-4 max-w-[64ch] text-[12.5px] leading-relaxed text-slate">
        Each bar is one ad, reaching back from today to the day it launched, so the longest bar is
        the oldest ad still running. Ticks are the rest of that rival&rsquo;s library. Meta publishes
        start dates but no spend, impressions or clicks, so length is the only evidence of what works.
        {proven === 0 && " Nothing in this set has reached ninety days, so none of it is proven yet."}
      </figcaption>
    </figure>
  );
}
