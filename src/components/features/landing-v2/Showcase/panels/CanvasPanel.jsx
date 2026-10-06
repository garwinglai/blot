import Image from "next/image";
import {
  ArrowUturnLeftIcon, ArrowUturnRightIcon, ViewfinderCircleIcon, SparklesIcon,
  ArrowUpTrayIcon,
} from "@heroicons/react/24/outline";
import AiGeneratedPill from "../../AiGeneratedPill";

// The canvas toolbar, as CanvasToolbar draws it: undo/redo as bare icons, then
// the named tools. Crop / Text / Shapes are deterministic (no model runs when
// you drag a crop handle) and sit next to the AI edit field on purpose, since
// that split is the product's whole position on generative editing.
// The product's own shapes glyph (ShapesMenu.jsx) — heroicons has nothing for
// it, and a square-plus-circle is what the real toolbar draws.
function ShapesIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="3" width="11" height="11" rx="1.5" />
      <circle cx="15.5" cy="15.5" r="5.5" />
    </svg>
  );
}

// "Upload" leads, answering the tab's own promise: "Generate AI ads or upload
// your own." It's also true — the canvas takes images you add, which is what
// the version strip below is a record of.
const TOOLS = [
  { label: "Upload", Icon: ArrowUpTrayIcon },
  { label: "Crop", Icon: ViewfinderCircleIcon },
  { label: "Text", Icon: null },
  { label: "Shapes", Icon: ShapesIcon },
];

// Every version, oldest first: the competitor ad this started from, the seller's
// own photo of the shoe, then the two Blot built from the pair of them.
//
// ⚠️ The first two are the user's, the last two are Blot's, and `mine` marks
// the split: the strip is proof that your own pictures go in and come back out
// as ads, and every step stays clickable.
//
// ⚠️ One real chain, not four pictures that look alike. build-1 and build-2
// were made on the v2 path with competitor.webp as the ad to follow and
// product.webp as the owner's photo (scripts/landing-ads), the same inputs the
// product takes. Swapping any one for an unrelated image breaks the scene's claim.
const HISTORY = [
  { src: "/landing/showcase/ads/competitor.webp", label: "Competitor ad", mine: true },
  { src: "/landing/showcase/ads/product.webp", label: "Your photo", mine: true },
  { src: "/landing/showcase/ads/build-1.webp", label: "Blot's first build" },
  { src: "/landing/showcase/ads/build-2.webp", label: "Current", active: true },
];

function Toolbar() {
  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-slate/10 px-3 py-2">
      <ArrowUturnLeftIcon className="h-4 w-4 shrink-0 text-slate" />
      <ArrowUturnRightIcon className="h-4 w-4 shrink-0 text-slate/40" />
      <span className="mx-1.5 h-4 w-px bg-slate/15" />
      {TOOLS.map(({ label, Icon }) => (
        <span key={label} className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium text-slate md:px-2">
          {Icon ? <Icon className="h-3.5 w-3.5" /> : <span className="font-serif text-[13px] leading-none">T</span>}
          {/* ⚠️ Icons only below sm. Undo, redo, three named tools and the AI
              disclosure don't fit at narrow widths, and the disclosure is a
              legally-meaningful label that must not lose the fight for space.
              Every tool carries a real glyph, so dropping the word costs
              recognition, not meaning. */}
          <span className="hidden sm:inline">{label}</span>
        </span>
      ))}
      {/* Desktop only: at 375px this was the row that pushed the tools into
          each other until undo and redo overlapped. */}
      <span className="ml-auto hidden shrink-0 text-[10px] uppercase tracking-wide text-slate sm:block">1080 x 1350</span>

      {/* ⚠️ The disclosure lives in the toolbar rail, not pinned on the art
          itself, where it would land on the ad's own call-to-action at narrow
          widths — a label about the picture, covering the picture.

          ml-auto only when the dimensions are hidden, so the two never fight
          over the same edge. */}
      <AiGeneratedPill className="ml-auto shrink-0 opacity-70 sm:ml-2" />
    </div>
  );
}

// ⚠️ Alt text describes the variant, not the product. Six images captioned
// "ad for a trail running shoe" would read to a screen reader as the same
// thing six times.
//
// The last two are desktop-only (`phoneToo` marks which): a phone shows four
// bigger tiles rather than shrinking all six, since this scene's job is
// showing what the ads look like.
const BUILDS = [
  { src: "/landing/showcase/ads/build-1.webp", alt: "Ad variant in the competitor's layout, a headline band over the shoe", phoneToo: true },
  { src: "/landing/showcase/ads/build-2.webp", alt: "Ad variant in the same layout with a coral button band", phoneToo: true },
  { src: "/landing/showcase/ads/build-3.webp", alt: "Ad variant showing muddy shoes on a doormat after a run", phoneToo: true },
  { src: "/landing/showcase/ads/build-4.webp", alt: "Ad variant with a customer quote under the shoe on wet rock", phoneToo: true },
  { src: "/landing/showcase/ads/build-5.webp", alt: "Ad variant with a close crop of the sole gripping wet rock" },
  { src: "/landing/showcase/ads/build-6.webp", alt: "Ad variant showing a runner mid-stride on a wet trail" },
];

export default function CanvasPanel() {
  return (
    <div className="flex h-full flex-col">
      <Toolbar />

      {/* The stage is SUNKEN (bg-sand) so the artboard reads as sitting on
          something. An ad floating on the same surface as its own toolbar is a
          picture in a panel, not a document in an editor. */}
      <div className="relative flex min-h-[250px] flex-1 items-center justify-center overflow-hidden bg-sand p-2 md:min-h-0 md:p-3">
        {/* ⚠️ The artboard is width-driven on a phone and height-driven on a
            desktop. Desktop gives this panel a definite height to fill, so
            h-full plus the 4:5 ratio derives the width. A phone panel sizes to
            its content, so there is no definite height for h-full to resolve
            against — it collapses the artboard to zero. w-full with a cap
            drives it off the ratio instead, the one axis a phone actually has. */}
        {/* Ads, not crops of one ad: same shoe, same palette, same headline, a
            different composition each (gen-canvas-variants.mjs edits them all
            from the competitor ad plus the customer's photo). The scene's claim
            is that Blot hands you a set to test, and one artboard can only ever
            show one ad.

            ⚠️ The grid's aspect is derived from the column count, not chosen:
            every tile is a 4:5 ad, so 2 columns × 2 rows is 4:5 and 3 columns ×
            2 rows is 6:5. Desktop sizing is height-driven, so the wrong ratio
            here derives the wrong width and either overflows the stage or
            leaves it half empty.

            3 columns on desktop, not 2, because the stage is wide and the ads
            are tall: at 4:5 the tiles stay under half the stage's width with
            the rest dark on both sides, and at 6:5 the spare width goes to two
            more ads instead of empty space.

            The phone cap is a height budget more than a width choice: every
            pixel of width in a 2x2 4:5 grid costs 1.25 of height, so the cap
            stays low enough that this panel matches the other scenes' height. */}
        <div className="relative grid aspect-[4/5] w-full max-w-[260px] grid-cols-2 grid-rows-2 gap-1.5 md:aspect-[6/5] md:h-full md:w-auto md:max-w-none md:grid-cols-3 md:gap-2">
          {BUILDS.map(({ src, alt, phoneToo }) => (
            <div
              key={src}
              className={`relative overflow-hidden rounded-md shadow-lg shadow-ink/15 ring-1 ring-ink/10 ${
                phoneToo ? "" : "hidden md:block"
              }`}
            >
              <Image
                src={src}
                alt={alt}
                fill
                sizes="(min-width: 768px) 130px, 130px"
                className="object-cover"
              />
            </div>
          ))}
        </div>
      </div>

      {/* AI edit field and the version strip share one row: in a 4:5 artboard,
          every pixel of panel height is a pixel of artboard width, so stacking
          them would quietly shrink the ad this scene exists to show.

          The field carries a real instruction rather than a placeholder, since
          "Describe your edit" teaches nothing about what it will accept. */}
      <div className="flex shrink-0 items-center gap-2 border-t border-slate/10 px-2.5 py-1.5 md:px-3 md:py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-ink/[0.03] px-2 py-1.5 md:px-2.5 md:py-2">
          <SparklesIcon className="h-3.5 w-3.5 shrink-0 text-plum" />
          <span className="min-w-0 flex-1 truncate text-[12px] text-slate">
            Keep the layout, use my shoe and my green
          </span>
        </div>
        {/* The hairline splits "yours" from "Blot's" in one pixel, instead of a
            row of captions that would be unreadable under 28px thumbnails and
            would cost the artboard another row of height. */}
        <div className="flex shrink-0 items-center gap-1.5">
          {HISTORY.map((h, i) => (
            <span key={h.src} className="flex shrink-0 items-center gap-1.5">
              {i > 0 && !h.mine && HISTORY[i - 1].mine && (
                <span className="h-6 w-px bg-slate/25" aria-hidden="true" />
              )}
              <span
                title={h.label}
                className={`relative h-7 w-7 overflow-hidden rounded-lg border-2 md:h-8 md:w-8 ${
                  h.active ? "border-plum" : "border-transparent"
                }`}
              >
                <Image src={h.src} alt={h.label} fill sizes="32px" className="object-cover" />
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
