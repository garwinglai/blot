import Image from "next/image";
import { ArrowUpIcon } from "@heroicons/react/24/solid";

// What the user types to start the step. One treatment for all four steps, so
// the ladder reads left = the ask, right = what Blot hands back. Reference
// images ride under the pill the way the real composer stacks attachments.
//
// ⚠️ IT IS A COMPOSER, NOT A CAPTION, and it has to look like one. Set as a
// quiet outlined pill sitting mt-5 under the caption, it read as a third line of
// body copy — the one element on the page the reader is supposed to picture
// themselves typing, and it was the least noticeable thing in the step. Three
// things fix that and all three are doing work:
//
//   a real send button — the strongest signal that something is an input rather
//   than a label, and the same affordance the hero composer uses, so the two
//   read as the same object in two places. It also replaced the leading "@",
//   which was carrying that job badly: an @ means MENTION, not compose, and none
//   of these four asks actually mentions anything;
//   white on paper — the page is warm off-white, so an element that is actually
//   white lifts off it without needing a heavier border;
//   air above it — mt-10 rather than mt-5, so it stops being the last line of
//   the paragraph and becomes its own thing.
export default function PromptChip({ text, images }) {
  // One ask or several. Step 3 sends two — research, then generate from what the
  // research found — and a step that does two jobs reads better as two asks than
  // as one sentence bridged with "and/or".
  const asks = Array.isArray(text) ? text : [text];

  return (
    <div className="mt-8 md:mt-10">
      {/* items-start so several asks share a left edge and read as a stack of
          messages rather than as centred pills of different widths. */}
      <div className="flex flex-col items-start gap-2.5">
        {asks.map((ask) => (
          // rounded-2xl, not rounded-full: an ask can wrap to two lines on
          // mobile, and a full radius on a two-line block reads as a lozenge.
          <div
            key={ask}
            className="inline-flex max-w-full items-center gap-3 rounded-2xl border border-ink/10 bg-white py-2 pl-4 pr-2 shadow-[0_4px_16px_rgba(42,42,46,0.08)]"
          >
            <span className="min-w-0 text-[14px] leading-snug text-ink">{ask}</span>
            {/* Dark on a light card, the inverse of the hero's paper button on a
                coal card. Same shape, same icon, same meaning: press to send. */}
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coal text-cream">
              <ArrowUpIcon className="h-4 w-4" />
            </span>
          </div>
        ))}
      </div>

      {images?.length > 0 && (
        <div className="mt-2.5 flex gap-2">
          {images.map((img) => (
            <div
              key={img.label}
              className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate/15"
            >
              <Image src={img.src} alt={img.label} fill sizes="64px" className="object-cover" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
