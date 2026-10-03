"use client";

import { LockClosedIcon } from "@heroicons/react/16/solid";

/**
 * Why nothing on the page can be changed while the ads are being made.
 *
 * ⚠️ ONE STRIP OVER EVERY PANE, NOT A LOCK PER FIELD. The campaign, each ad set and each ad
 * all lock themselves during the build (the build is still writing into the same draft), but
 * none of them said so: fields simply stopped responding, which reads as broken. Said once,
 * above whichever pane is open, the owner knows before they click.
 */
export default function EditPausedBanner() {
  return (
    <div role="status" className="shrink-0 flex items-center gap-2 border-b border-plum/15 bg-plum/[0.06] px-4 py-2">
      <LockClosedIcon className="h-3.5 w-3.5 shrink-0 text-plum" aria-hidden="true" />
      <p className="min-w-0 text-[12px] leading-snug text-ink">
        Editing is paused until your ads are ready.
        <span className="text-slate"> You can still look around.</span>
      </p>
    </div>
  );
}
