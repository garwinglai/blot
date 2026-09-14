import Image from "next/image";
import { ArrowTopRightOnSquareIcon, BookmarkIcon, Square2StackIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import { Chip } from "./PanelChrome";

// simple-icons Facebook path, lifted from the panel's own PlatformIcon. It is
// monochrome slate there and monochrome slate here: full-colour FB blue would be
// the loudest thing in a card whose argument is a date.
const FB_PATH =
  "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z";

// ⚠️ Three different ad archetypes, not three of the same shot: editorial
// lifestyle, product-on-colour, and a UGC-style phone photo, since the panel
// is arguing that you can see what shape a working ad takes in your market.
// Generated for this panel (scripts/gen-showcase-research-ads.mjs).
//
// ⚠️ `running` and `variations` are the whole argument. Meta hides spend and
// CTR, so time-live is the strongest public signal that something works, and
// rewrite count is the second: nine versions means somebody kept paying to
// improve it. Both come off the ad library's own dates, same as the real card.
const ADS = [
  {
    src: "/landing/research/eyewear/comp-lifestyle.webp",
    brand: "Lumen Optics",
    running: "Running 1.2y",
    variations: 9,
    headline: "The last pair you'll buy this year",
    body: "Italian acetate, hand-polished. Scratch-resistant lenses backed by a 2-year warranty.",
    saved: true,
  },
  {
    src: "/landing/research/eyewear/comp-product.webp",
    brand: "Northbound",
    running: "Running 7mo",
    variations: 6,
    headline: "$95. No showroom markup.",
    body: "We skipped the middlemen so you don't pay for them. Free returns for 60 days.",
  },
  {
    src: "/landing/research/eyewear/comp-ugc.webp",
    brand: "Fieldnote Supply",
    running: "Running 3mo",
    variations: 3,
    headline: "Two pairs, one price",
    body: "Real customers, real reviews. Over 4,000 five-star ratings and counting.",
    desktopOnly: true,
  },
];

// ⚠️ Two cards on a phone, three from md: at phone width, three across leaves
// each card too narrow for its fields to read (the advertiser name truncates,
// the headline breaks mid-word). A wider card wraps less text, so two across
// is not just more readable, it's shorter too. The real panel's own container
// query drops to two columns at this width for the same reason.
function AdCard({ ad }) {
  return (
    <article className={`flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate/15 bg-paper ${ad.desktopOnly ? "hidden md:flex" : ""}`}>
      {/* ⚠️ The picture flexes (flex-1), the words do not (shrink-0). Flex
          children shrink by default, and line-clamp brings its own `overflow:
          hidden`, so if the text column were left to shrink, a clamped
          headline would render in a box shorter than its own line height and
          get cut mid-glyph rather than truncated with an ellipsis. The photo
          crops instead (object-cover), and min-h keeps that crop from
          collapsing to nothing in a short row. */}
      <div className="relative min-h-[88px] w-full flex-1 bg-slate/8">
        <Image src={ad.src} alt="" fill sizes="(min-width:768px) 200px, 45vw" className="object-cover" />
      </div>

      <div className="flex shrink-0 flex-col gap-1.5 p-2.5">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-ink">{ad.brand}</p>
            {/* The live dot is what separates an ad running now from one the
                advertiser retired, and "now" is the only tense this panel is
                about. Same emerald the real StatusLine uses. */}
            <p className="flex items-center gap-1.5 text-[10px] text-slate">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sage" />
              {ad.running}
            </p>
          </div>
          {ad.saved ? (
            <BookmarkSolidIcon className="h-3.5 w-3.5 shrink-0 text-ink" />
          ) : (
            <BookmarkIcon className="h-3.5 w-3.5 shrink-0 text-slate" />
          )}
        </header>

        <p className="line-clamp-2 text-[12px] font-medium leading-snug text-ink">{ad.headline}</p>
        <p className="line-clamp-2 text-[10px] leading-relaxed text-slate">{ad.body}</p>

        <footer className="mt-auto flex items-center justify-between gap-2 pt-0.5 text-slate">
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
              <path d={FB_PATH} />
            </svg>
            <span className="flex items-center gap-0.5 text-[10px]">
              <Square2StackIcon className="h-3.5 w-3.5" />
              {ad.variations}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate">
            View
            <ArrowTopRightOnSquareIcon className="h-3 w-3" />
          </span>
        </footer>
      </div>
    </article>
  );
}

// A replica of the live Research panel, not a grid of pictures: the search term
// in the header, the free view controls, cards that carry the advertiser and its
// copy, and the one paid action at the foot.
export default function ResearchPanelShowcase() {
  return (
    <div className="flex h-full flex-col p-2.5 md:p-3">
      <div className="mb-2 flex shrink-0 items-baseline gap-2 pl-1 md:mb-2.5">
        <h3 className="shrink-0 text-[13px] font-semibold text-ink md:text-[15px]">Research</h3>
        <span className="min-w-0 truncate text-[11px] text-slate md:text-[12px]">&middot; &ldquo;sunglasses&rdquo;</span>
      </div>

      <div className="mb-2 flex shrink-0 items-center gap-1 pl-1 md:mb-2.5">
        <Chip label="All" count={24} active />
        <Chip label="Video" count={9} />
        <Chip label="Static" count={15} />
        <span className="ml-auto hidden text-[10px] text-slate sm:inline">Longest running first</span>
      </div>

      {/* Three across is what the real panel's container query resolves to at
          this width (@min-[520px]:grid-cols-3), so the replica inherits the
          layout rather than picking one. */}
      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 md:grid-cols-3">
        {ADS.map((ad) => (
          <AdCard key={ad.src} ad={ad} />
        ))}
      </div>

      {/* The panel's one paid action, and the only honest account of why a grid
          that says 24 is showing three. Everything above it narrows what is
          already loaded and costs nothing. */}
      <div className="mt-2 flex shrink-0 items-center justify-between gap-3 pl-1 md:mt-2.5">
        <span className="hidden text-[10px] text-slate sm:inline">Load more searches Meta for this format.</span>
        <span className="text-[10px] text-slate sm:hidden">21 more running</span>
        <span className="shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium text-ink ring-1 ring-ink/10">
          Load more
        </span>
      </div>
    </div>
  );
}
