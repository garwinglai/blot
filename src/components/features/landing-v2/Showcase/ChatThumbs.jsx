import Image from "next/image";
import { ArrowUpTrayIcon, PaperClipIcon } from "@heroicons/react/24/outline";

// The images riding along with an ask: a tagged product, an ad dragged in from
// the research panel, or a photo uploaded straight off the seller's computer.
// All three are real affordances — research cards carry drag data
// (CompetitorAdCard.onDragStart), the composer resolves "@" against the catalog,
// and it takes file drops — so this row shows things a visitor can actually do,
// not a mock-up of a feature.
//
// Inside the bubble, above the words. That is the order the composer builds them
// in and the order they read in: what I'm pointing at, then what to do with it.
export default function ChatThumbs({ thumbs }) {
  if (!thumbs?.length) return null;

  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {thumbs.map((thumb) => (
        <span
          key={thumb.src}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cream/10 py-1 pl-1 pr-2 ring-1 ring-cream/15"
        >
          <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-md">
            <Image
              src={thumb.src}
              alt=""
              fill
              sizes="24px"
              className="object-cover"
            />
          </span>
          {/* ⚠️ THE GLYPH IS THE PROVENANCE, and it is the whole reason a reader
              learns they can bring their OWN pictures here. A paperclip means
              dragged in from somewhere else in Blot; a tray arrow means uploaded
              off your machine. Without the split, two thumbnails side by side
              read as two of the same thing and "or upload your own" is a claim
              the section makes in the headline and never shows. */}
          {thumb.source === "dragged" && (
            <PaperClipIcon className="h-3 w-3 shrink-0 text-cream/50" />
          )}
          {thumb.source === "uploaded" && (
            <ArrowUpTrayIcon className="h-3 w-3 shrink-0 text-cream/50" />
          )}
          <span className="max-w-[92px] truncate text-[11px] leading-none text-cream/80">
            {thumb.label}
          </span>
        </span>
      ))}
    </div>
  );
}
