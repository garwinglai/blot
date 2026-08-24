import { ArrowUpIcon } from "@heroicons/react/24/outline";

// The composer, pinned to the bottom of the chat column where the real one
// lives. Decorative: no input, no handler, and the whole section has no way to
// send anything.
//
// It is here for two reasons and the second is the real one. First, the column
// was 456px tall holding two turns, and the dead band under them read as a
// screenshot with its bottom cropped off. Second, and this is what earns it: the
// composer is where a visitor's own first minute with Blot starts. Showing the
// transcript without the box that produced it shows the output of a product and
// hides its input.
//
// ⚠️ DESKTOP ONLY. Reason one above is a DESKTOP problem — a phone stacks the
// chat over the panel and there is no dead band to fill, so here the composer is
// pure cost: at 375px it took a third of the chat card and pushed the panel,
// which is the actual payoff, most of the way off the screen. Reason two survives
// the cut because the hero's composer replica is already the first thing on the
// page, so a phone visitor has met the input box long before this section.
//
// ⚠️ SHAPE AND COLOUR ARE THE PRODUCT'S, not this page's: bg-coal, the same
// 12px 12px 12px 0 radius as the message bubble above it, and a paper-on-ink
// round send button (ChatInputToolbar). The hero's replica makes the same call.
//
// The placeholder teaches "@" rather than saying "Type a message". A placeholder
// that describes the box it sits in has taught the reader nothing they could not
// see; this one names the trigger that is least guessable from outside.
export default function ShowcaseComposer() {
  return (
    <div className="mt-auto hidden px-4 pb-4 md:block md:px-5 md:pb-5" aria-hidden="true">
      <div
        className="flex items-end gap-3 bg-coal px-4 py-3"
        style={{ borderRadius: "12px 12px 12px 0" }}
      >
        <span className="min-w-0 flex-1 truncate pb-1 text-[13px] text-cream/50">
          Ask anything, or <span className="text-grape">@</span> a product
        </span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-ink">
          <ArrowUpIcon className="h-4 w-4" strokeWidth={2} />
        </span>
      </div>
    </div>
  );
}
