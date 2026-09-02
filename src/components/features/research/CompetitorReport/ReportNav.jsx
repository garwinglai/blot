"use client";

/**
 * Jump between rivals without scrolling past four of them.
 *
 * ⚠️ FIVE COMPETITORS IS A LONG PAGE. Each one carries a header, two fact lines
 * and up to five ad cards with their copy and creative, so the fifth brand is
 * several screens down and getting back to the second means scrolling blind.
 *
 * ⚠️ A LEFT COLUMN ONLY WHERE THERE IS ROOM FOR ONE. This panel sits beside a
 * chat column the owner can drag, and a 9rem rail taken out of a 360px panel
 * leaves the ad grid too narrow to draw a card. Wide, it is a sticky rail;
 * narrow, the same list becomes a scrolling strip along the top. Container
 * queries, not viewport ones, because the panel's width is not the window's.
 *
 * ⚠️ NO SCROLL LISTENER, SO NOTHING HERE TRACKS "WHICH SECTION AM I IN". That
 * needs an IntersectionObserver per section and a highlight that fights the
 * user's own scrolling, and it buys very little on a list of five. Anchors do
 * the whole job — `scroll-mt` on the sections keeps a heading clear of the top.
 */
export default function ReportNav({ brands, sectionId, winnersCount, hasAngles }) {
  if (!brands.length) return null;

  return (
    <nav
      aria-label="Jump to a competitor"
      className="mb-4 @[52rem]:mb-0 @[52rem]:sticky @[52rem]:top-0 @[52rem]:self-start"
    >
      {/* ⚠️ THE ORDER FOLLOWS THE PAGE, WHICH NOW LEADS WITH THE FINDINGS. A jump
          list that disagrees with the thing it scrolls is worse than none: the
          reader learns its order once and then it lies to them. */}
      <ul className="flex gap-1 overflow-x-auto pb-1 @[52rem]:flex-col @[52rem]:gap-0.5 @[52rem]:overflow-visible @[52rem]:pb-0">
        {hasAngles && (
          <li className="shrink-0 @[52rem]:shrink">
            <a
              href="#research-angles"
              className="block rounded-md px-2 py-1 text-[12px] font-medium leading-snug text-slate transition-colors hover:bg-slate/10 hover:text-ink"
            >
              What they sell on
            </a>
          </li>
        )}
        {winnersCount > 0 && (
          <li className="shrink-0 @[52rem]:shrink">
            <a
              href="#research-winners"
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
