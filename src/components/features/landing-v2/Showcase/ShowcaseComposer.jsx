import { ArrowUpIcon } from "@heroicons/react/24/outline";

// The composer, pinned to the bottom of the chat column where the real one
// lives. Decorative: no input, no handler, and the whole section has no way to
// send anything.
//
// It shows the input that produced the transcript, and on desktop it fills the
// band under the turns. Desktop only: on a phone it pushes the panel off screen,
// and the hero's composer replica has already shown the input box.
//
// Shape and colour are the product's (ChatInputToolbar): bg-coal, the message
// bubble's 12px 12px 12px 0 radius, and a paper-on-ink round send button.
//
// The placeholder names "@", the trigger least guessable from outside.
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
