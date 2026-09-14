"use client";

/**
 * Jump between rivals without scrolling past four of them.
 *
 * Wide, it is a sticky left rail. Narrow, the same list is a scrolling strip
 * along the top. These are container queries, not viewport ones, because the
 * panel sits beside a draggable chat column and its width is not the window's.
 *
 * Plain anchors, no active-section tracking. `scroll-mt` on the sections keeps
 * a heading clear of the top.
 */
export default function ReportNav({ brands, sectionId, movesCount, hasOffers }) {
  if (!brands.length) return null;

  return (
    <nav
      aria-label="Jump to a competitor"
      className="mb-4 @[52rem]:mb-0 @[52rem]:sticky @[52rem]:top-0 @[52rem]:self-start"
    >
      {/* The order must match the page, which leads with the findings. */}
      <ul className="flex gap-1 overflow-x-auto pb-1 @[52rem]:flex-col @[52rem]:gap-0.5 @[52rem]:overflow-visible @[52rem]:pb-0">
        {hasOffers && (
          <li className="shrink-0 @[52rem]:shrink">
            <a
              href="#research-offers"
              className="block rounded-md px-2 py-1 text-[12px] font-medium leading-snug text-slate transition-colors hover:bg-slate/10 hover:text-ink"
            >
              What they offer
            </a>
          </li>
        )}
        {movesCount > 0 && (
          <li className="shrink-0 @[52rem]:shrink">
            <a
              href="#research-moves"
              className="block rounded-md px-2 py-1 text-[12px] font-medium leading-snug text-slate transition-colors hover:bg-slate/10 hover:text-ink"
            >
              What to take from this
            </a>
          </li>
        )}
        {brands.map((b, i) => (
          <li
            key={b.page_id || b.page_name}
            className={`shrink-0 @[52rem]:shrink ${
              i === 0 ? "@[52rem]:mt-1 @[52rem]:border-t @[52rem]:border-silver/20 @[52rem]:pt-1" : ""
            }`}
          >
            <a
              href={`#${sectionId(b, i)}`}
              className="block truncate rounded-md px-2 py-1 text-[12px] text-slate transition-colors hover:bg-slate/10 hover:text-ink"
            >
              <span className="mr-1.5 tabular-nums text-slate/60">{i + 1}</span>
              {b.page_name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
