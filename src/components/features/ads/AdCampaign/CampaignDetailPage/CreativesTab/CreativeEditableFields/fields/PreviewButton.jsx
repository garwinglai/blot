"use client";

import { EyeIcon } from "@heroicons/react/24/outline";

/**
 * Opens the ad's placement preview. Sits beside Change in the asset header and
 * is styled apart from it on purpose: Preview is a solid plum fill with an eye
 * (the main way to see the ad in place), Change is a plain outline (edit). Two same-looking
 * text links side by side read as one control.
 */
export default function PreviewButton({ onClick }) {
  if (!onClick) return null;
  return (
    <button
      type="button"
      // Called bare: the opener takes an optional placement, and a click event is not one.
      onClick={() => onClick()}
      className="inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[11.5px] font-medium text-on-plum shadow-sm transition-colors hover:bg-plum/90"
    >
      <EyeIcon className="h-3.5 w-3.5" aria-hidden="true" />
      Preview
    </button>
  );
}
