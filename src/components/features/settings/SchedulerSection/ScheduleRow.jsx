"use client";

import { PauseIcon, PencilSquareIcon, PlayIcon, TrashIcon } from "@heroicons/react/24/outline";
import { IconButton } from "@/components/ui/IconButton";
import { describeWindow, zoneLabel, zoneDiffersFromViewer } from "@/lib/scheduler/describeSchedule";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

/**
 * "Mon, Sep 22 at 5:00 AM" — always rendered in the SCHEDULE's zone, not the
 * reader's, because that is the zone the owner chose.
 *
 * ⚠️ THIS IS WHEN THE RUN STARTS, WHICH IS NOT THE TIME THEY PICKED. `next_run_at` already has
 * the two-hour lead in it, so the label beside it says "starts" and the line above gives the
 * window it lands in. Calling this "Next report at 5:00 AM" next to a window ending at 8:00
 * would read as two surfaces disagreeing.
 *
 * The city is named only when the reader is somewhere else. Someone reading this at
 * home already knows which 7am it means, and appending their own city to every row
 * is noise; appending it while they are travelling is the one time it matters.
 */
function formatNextRun(iso, timeZone) {
  if (!iso) return null;
  try {
    const when = new Intl.DateTimeFormat("en-US", {
      timeZone, weekday: "short", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit",
    }).format(new Date(iso));
    return zoneDiffersFromViewer(timeZone) ? `${when}, ${zoneLabel(timeZone)} time` : when;
  } catch {
    return null;
  }
}

// Why Blot stopped it, in the owner's words. A paused row with no explanation reads
// as broken, and the fix is almost always one thing they can do right now.
const PAUSED_BECAUSE = {
  campaign_not_live: "Paused: the campaign isn't live on Meta",
  trial_ended: "Stopped: your free trial ended",
  out_of_credits: "Stopped: you ran out of credits",
  meta_disconnected: "Paused: Blot can't reach your Meta account",
};

/**
 * ⚠️ "PAUSED" AND "NOT STARTED YET" ARE THE SAME ROW AND THE OPPOSITE SENTENCE. Blot now makes
 * an agent when it builds a plan, so an agent can be switched off having never run once: the
 * campaign is still a draft. Calling that "Paused: the campaign isn't live on Meta" reads as
 * something that broke, on a campaign nobody has launched yet and where nothing is wrong.
 *
 * `last_run_at` is what tells them apart, and it is the honest test rather than a proxy: an
 * agent that has reported before was genuinely stopped, and one that never has is waiting.
 */
function pausedLine(schedule) {
  if (schedule.paused_reason === AUTO_PAUSED_REASON && !schedule.last_run_at) {
    return "Starts when this campaign goes live";
  }
  return PAUSED_BECAUSE[schedule.paused_reason] || "Paused";
}

/**
 * One agent in the list.
 *
 * ⚠️ `busy` IS PER ACTION, not per row. Pausing and deleting are different waits with
 * different outcomes, and a single flag would spin every button on the row for
 * whichever one was pressed — which reads as "the whole row is doing something" when
 * only one thing is.
 */
export default function ScheduleRow({ schedule, onEdit, onToggle, onDelete, busy = null }) {
  const campaign = schedule.campaigns;
  const active = schedule.is_active;
  const nextRun = active ? formatNextRun(schedule.next_run_at, schedule.timezone) : null;
  const pausedNote = !active ? pausedLine(schedule) : null;

  return (
    <div className={`flex items-start justify-between gap-4 py-3.5 border-b border-silver/30 last:border-b-0 ${active ? "" : "opacity-70"}`}>
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink truncate">{schedule.name}</p>
        <p className="text-xs text-slate mt-0.5 truncate">
          {campaign?.name || "Campaign removed"}
        </p>
        <p className="text-xs text-slate mt-1">{describeWindow(schedule)}</p>
        {nextRun && <p className="text-xs text-slate mt-0.5">Next one starts {nextRun}</p>}
        {/* Apricot means "something needs you". A draft waiting to launch does not, so the
            waiting line stays slate and only real stoppages carry the warning colour. */}
        {pausedNote && (
          <p className={`text-xs mt-0.5 ${pausedNote.startsWith("Starts when") ? "text-slate" : "text-apricot-deep"}`}>{pausedNote}</p>
        )}
        {/* The last outcome, so an agent that has been quietly failing is visible
            here rather than only in a log nobody on this screen can read. */}
        {active && schedule.last_run_status === "failed" && (
          <p className="text-xs text-apricot-deep mt-0.5">Last report didn&rsquo;t run. Blot will try again.</p>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {/* `label` IS the accessible name and the tooltip — see IconButton. Naming the
            agent in it matters here: a list of identical buttons is unusable to a
            screen reader otherwise. */}
        <IconButton
          icon={PencilSquareIcon}
          onClick={() => onEdit(schedule)}
          disabled={!!busy}
          label={`Edit ${schedule.name}`}
        />
        <IconButton
          icon={active ? PauseIcon : PlayIcon}
          onClick={() => onToggle(schedule)}
          loading={busy === "toggle"}
          disabled={!!busy}
          label={active ? `Pause ${schedule.name}` : `Turn on ${schedule.name}`}
        />
        <IconButton
          icon={TrashIcon}
          onClick={() => onDelete(schedule)}
          loading={busy === "delete"}
          disabled={!!busy}
          label={`Delete ${schedule.name}`}
        />
      </div>
    </div>
  );
}
