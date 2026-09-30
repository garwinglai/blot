"use client";

import { ArrowRightIcon } from "@heroicons/react/20/solid";

const plural = (n) => `${n} ad${n === 1 ? "" : "s"}`;

/**
 * The picker's ways on (owner call 2026-09-29). Bottom right, two buttons: share images first,
 * or generate every ad now. Bottom left, Esc: the picker closes and the owner is back in the
 * conversation, and asking Blot for the angles again puts it back up.
 */
export default function PickFooter({ count, verb, pictures, onRun, onPictures, onClose, busy = false }) {
  const label = verb === "Generate" ? "Generate ads" : `Run ${plural(count)}`;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-2.5">
      <button type="button" onClick={onClose || undefined} disabled={!onClose} className="flex shrink-0 items-center gap-1.5 text-[12px] text-slate transition-colors hover:text-ink disabled:opacity-40">
        <kbd className="rounded border border-silver px-1 py-px font-sans text-[11px] text-slate">Esc</kbd>
        to cancel
      </button>
      <div className="flex min-w-0 items-center gap-2">
        {pictures && (
          <button
            type="button"
            disabled={!count || busy}
            onClick={onPictures}
            className="shrink-0 rounded-lg border border-plum/40 px-3 py-1.5 text-[13px] font-semibold text-plum transition-colors hover:bg-plum/[0.06] disabled:cursor-default disabled:opacity-40"
          >
            Discuss images in detail
          </button>
        )}
        <button
          type="button"
          disabled={!count || busy}
          onClick={onRun}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-plum px-3.5 py-1.5 text-[13px] font-semibold text-on-plum transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          {count ? label : "Pick at least one"}
          <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
