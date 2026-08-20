"use client";

import { Button } from "@/components/ui/Button";

/**
 * Take a pushed-but-paused campaign live, from the plan header.
 *
 * ⚠️ THE ONLY OTHER DOOR IS A MODAL YOU CAN ONLY SEE ONCE. Push ends on a
 * success modal offering "Go live now"; dismiss it, or come back tomorrow, and
 * the campaign sits paused on Meta with nothing in Blot offering to start it.
 * The owner's own words: they'd pushed, not gone live, and had to do it in Ads
 * Manager. A campaign Blot built and can start should be startable from the
 * screen that shows it.
 *
 * Renders only when there is something to start: pushed, and never live. A
 * campaign that ran and was paused is a different decision (resume, with its
 * spend history behind it) and does not belong on a button labelled Go live.
 */
export default function HeaderGoLive({ show, status, error, onGoLive }) {
  if (!show) return null;

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        onClick={onGoLive}
        disabled={status === "busy"}
        aria-label="Take this campaign live on Meta"
      >
        {status === "busy" ? "Going live…" : "Go live"}
      </Button>
      {status === "error" && error && (
        <p className="max-w-[220px] text-right text-[11px] leading-snug text-red-600">{error}</p>
      )}
    </div>
  );
}
