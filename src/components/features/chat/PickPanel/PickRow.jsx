"use client";

import { CheckIcon } from "@heroicons/react/16/solid";

/**
 * One concept in the picker: a checkbox, its id, and the line the ad opens on. A creative v2
 * ad also shows its copy and what its picture is underneath, since the owner is picking a whole ad.
 *
 * The id stays visible because it is how the ad is named from here on, in the pictures
 * question and on the campaign page.
 *
 * ⚠️ THEMED COLOURS ONLY. The picker is a `card`, which flips with the theme, so every
 * colour on it has to flip too: ink and slate for text, plum and on-plum for the accent.
 * A fixed `cream` or `coal` here is the first version's bug (dark in light mode).
 */
export default function PickRow({ id, text, copy = null, detail = null, checked, onToggle }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className="group flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/40"
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
          checked ? "border-plum bg-plum text-on-plum" : "border-silver group-hover:border-plum"
        }`}
      >
        {checked && <CheckIcon className="h-3 w-3" />}
      </span>
      <span className="w-6 shrink-0 text-[13px] font-semibold text-slate tabular-nums">{id}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={`text-[14px] leading-snug ${checked ? "text-ink" : "text-ink/75"}`}>{text}</span>
        {copy && <span className="text-[13px] leading-snug text-ink/70">{copy}</span>}
        {detail && <span className="text-[12.5px] leading-snug text-slate">{detail}</span>}
      </span>
    </button>
  );
}
