"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BlobbyHeader from "@/components/ui/BlobbyHeader";
import { Button } from "@/components/ui";
import AdTitleBar from "./AdTitleBar";

/**
 * Right-pane empty state for a box the user hasn't built into yet.
 *
 * After the angles lock in, every box is seeded with its angle but no image
 * or copy. We deliberately do NOT show the editable form by default — an empty
 * form reads as "fill this out yourself" when most users want Blot to build it.
 * So the pane offers the two real paths and nothing else:
 *
 *   - Build it myself   → opens the same editable fields every other ad uses,
 *                         so they can drop in their own image and write the copy
 *   - Ask Blot to build → hands off to chat, where Blot runs the same
 *                         conversation it ran for the campaign's other ads
 *
 * The title bar still renders on top (when we know which box is focused) so an
 * empty ad can be renamed or removed — same delete affordance as a full ad.
 */
export default function CreativeEmptyPane({
  creative = null,
  planId = null,
  readOnly = false,
  onBuildManually = null,
  onAskBlot = null,
  onCancelAskBlot = null,
  // Owned by the parent: this ad has been handed to Blot and the build is still
  // running. Lives up there so it survives the user clicking to another ad and
  // back — a build is a conversation over several turns, not one request.
  asked = false,
}) {
  // The row is still being created server-side (the optimistic "Add ad" box).
  // Neither path works until it exists, so show the wait instead of dead buttons.
  const pending = !!creative?._pending;

  // Local guard for the click itself. The long-lived "Blot is building this"
  // state is `asked`, from the parent. Both disable both buttons — they're
  // mutually exclusive decisions about the same box.
  const [clicking, setClicking] = useState(null);
  const busy = asked ? "blot" : clicking;

  const handleAskBlot = async () => {
    if (busy) return;
    setClicking("blot");
    try {
      await onAskBlot?.(creative);
    } finally {
      // `asked` takes over from here and holds until the ad is built or the
      // user cancels. The pane unmounts on success (the box stops being empty),
      // so nothing has to watch for completion.
      setClicking(null);
    }
  };

  const handleBuildManually = async () => {
    if (busy) return;
    setClicking("manual");
    try {
      // Synchronous today (the pane swaps to the form on the next render, so
      // these buttons unmount). Awaited anyway so the guard still holds if the
      // parent ever needs to do real work first.
      await onBuildManually?.(creative);
    } finally {
      setClicking(null);
    }
  };

  return (
    <div className="relative h-full overflow-hidden">
      {/* Laid over the pane, not above it, so Blottie and the buttons centre on the
          whole pane instead of on what is left under the title. */}
      {creative && !pending && (
        <div className="absolute inset-x-0 top-0 z-10">
          <AdTitleBar creative={creative} planId={planId} readOnly={readOnly} />
        </div>
      )}
      <div className="h-full flex flex-col items-center justify-center px-8 py-12">
        <div className="max-w-xs text-center">
          <BlobbyHeader trailSteps={3} />
          {pending ? (
            <p className="text-[13px] text-slate leading-relaxed">Adding your ad…</p>
          ) : (
            <>
              <p className="text-[13px] text-slate leading-relaxed">
                {busy === "blot"
                  ? "Blot is working on this ad with you in chat. It fills in here once you pick a creative it shows you."
                  : "Nothing in this ad yet. Build it yourself, or hand it to Blot."}
              </p>
              {!readOnly && (onBuildManually || onAskBlot) && (
                <div className="mt-5 flex flex-col gap-2">
                  {onAskBlot && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleAskBlot}
                        loading={busy === "blot"}
                        disabled={busy !== null}
                        className="flex-1 min-w-0"
                      >
                        {busy === "blot" ? "Building…" : "Ask Blot to build it"}
                      </Button>
                      {/* Only while it's running — a build can span several turns,
                          so there has to be a way out that isn't "wait it out". */}
                      {busy === "blot" && onCancelAskBlot && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onCancelAskBlot(creative)}
                          className="shrink-0"
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  )}
                  {onBuildManually && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleBuildManually}
                      loading={busy === "manual"}
                      disabled={busy !== null}
                      className="w-full"
                    >
                      Build it myself
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
