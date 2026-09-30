"use client";

import Thumb from "./Thumb";

/**
 * Each ad, and where its picture comes from, as the owner confirms it before the build
 * (owner call 2026-09-29). The list is the record, so what "Confirm and build" agrees to is
 * exactly what gets built. An ad Blot makes has no thumbnail, and says so in words.
 */
export default function Matchup({ items = [] }) {
  if (!items.length) return null;
  return (
    <ol className="my-3 space-y-3">
      {items.map((item, i) => (
        <li key={item.id} className="flex gap-3">
          <span className="w-5 shrink-0 pt-0.5 text-[13px] font-semibold text-ink/60 tabular-nums">{i + 1}.</span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-medium leading-snug text-ink">{item.hook}</p>
            {/* Wraps, so an enlarged picture pushes its words below it instead of squeezing them. */}
            <div className="mt-1.5 flex flex-wrap items-start gap-x-3 gap-y-2">
              <Thumb url={item.thumb} name={item.name} />
              <p className="min-w-[12rem] flex-1 text-[13px] leading-snug text-slate">
                {item.use}
                {item.note && <span className="block text-ink/75">&ldquo;{item.note}&rdquo;</span>}
              </p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
