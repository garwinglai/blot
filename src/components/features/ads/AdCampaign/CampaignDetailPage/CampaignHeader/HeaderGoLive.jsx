"use client";

import { Button } from "@/components/ui/Button";

/**
 * Start a campaign that is on Meta and not running, from the plan header.
 *
 * ⚠️ THE ONLY OTHER DOOR IS A MODAL YOU CAN ONLY SEE ONCE. Push ends on a
 * success modal offering "Go live now"; dismiss it, or come back tomorrow, and
 * the campaign sits paused on Meta with nothing in Blot offering to start it.
 * A campaign Blot built and can start should be startable from the screen that
 * shows it.
 *
 * ⚠️ AND IT COVERS PAUSED, NOT JUST NEVER-STARTED. The first cut showed it only
 * for `in_meta_drafts` on the reasoning that resuming a campaign with spend
 * behind it is a different decision. That reasoning is about Blot's data model,
 * not about the person: they are looking at a campaign that is not running and
 * they want it running. Both states get a button; only the word on it changes,
 * because "Go live" on something that already ran once would be wrong.
 *
 * Both go through the same activation — campaign, ad sets and ads all to ACTIVE.
 */
const LABELS = {
  in_meta_drafts: { idle: "Go live", busy: "Going live…" },
  paused: { idle: "Resume", busy: "Resuming…" },
};

export default function HeaderGoLive({ statusKey, status, error, onGoLive }) {
  const label = LABELS[statusKey];
  if (!label || !onGoLive) return null;

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        onClick={onGoLive}
        disabled={status === "busy"}
        aria-label={statusKey === "paused" ? "Resume this campaign on Meta" : "Take this campaign live on Meta"}
      >
        {status === "busy" ? label.busy : label.idle}
      </Button>
      {status === "error" && error && (
        <p className="max-w-[220px] text-right text-[11px] leading-snug text-red-600">{error}</p>
      )}
    </div>
  );
}
