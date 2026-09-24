"use client";

import { PauseIcon, PencilSquareIcon, PlayIcon, TrashIcon } from "@heroicons/react/24/outline";
import { IconButton } from "@/components/ui/IconButton";
import { describeWindow, zoneLabel, zoneDiffersFromViewer } from "@/lib/scheduler/describeSchedule";
import { pausedLine } from "@/lib/scheduler/pausedReason";
import { agentToggle } from "@/lib/scheduler/agentToggle";
import { agentState, AGENT_TONE_TEXT } from "@/lib/scheduler/agentStatus";
import { TERMINAL_CAMPAIGN_STATUSES } from "@/lib/scheduler/watchableCampaign";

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

/**
 * One agent in the list.
 *
 * ⚠️ `busy` IS PER ACTION, not per row. Pausing and deleting are different waits with
 * different outcomes, and a single flag would spin every button on the row for
 * whichever one was pressed — which reads as "the whole row is doing something" when
 * only one thing is.
 */
export default function ScheduleRow({ schedule, onEdit, onToggle, onDelete, onOpenCampaign = null, busy = null }) {
  const campaign = schedule.campaigns;
  const active = schedule.is_active;
  const isLive = campaign?.status === "live";
  const isFinished = TERMINAL_CAMPAIGN_STATUSES.includes(campaign?.status);
  /**
   * ⚠️ THE SAME RULE THE CAMPAIGN FOOTER USES, AND THIS ROW USED TO GET IT WRONG. It drew a
   * play button on every paused agent, a finished campaign's included. Pressing it genuinely
   * arms the agent, which then wakes, finds nothing on Meta, parks itself and sends "your agent
   * is paused" — one wasted run and one alarming notification to arrive back where it started.
   */
  const toggle = agentToggle(schedule, isLive);

  // ⚠️ ONLY WHEN A REPORT IS ACTUALLY COMING. "Next one starts Mon, Sep 22" on an agent whose
  // campaign has stopped is the row promising something the run will refuse.
  const nextRun = active && isLive ? formatNextRun(schedule.next_run_at, schedule.timezone) : null;
  const note = describeState({ schedule, active, isLive, isFinished });
  // The same word the campaign footer's pill draws, from the same function.
  const status = agentState(schedule, { isLive, isFinished });

  return (
    <div className={`flex items-start justify-between gap-4 py-3.5 border-b border-silver/30 last:border-b-0 ${active ? "" : "opacity-70"}`}>
      <div className="min-w-0">
        {/* ⚠️ THE STATE IS A WORD BESIDE THE NAME, matching the campaign footer's pill. The row
            spells everything out underneath, but an owner scanning a list of five agents reads
            the top line of each and nothing else, and "is this one running" was the question
            that line could not answer. */}
        <p className="flex items-baseline gap-1.5 text-sm font-medium">
          <span className="truncate text-ink">{schedule.name}</span>
          <span className="text-slate/40" aria-hidden="true">·</span>
          <span className={`shrink-0 ${AGENT_TONE_TEXT[status.tone]}`}>{status.word}</span>
        </p>
        {/* ⚠️ THE UNDERLINE IS PERMANENT, NOT ON HOVER. This is the only way from an agent to
            the campaign it watches, and a target that only announces itself once the pointer is
            already on it is a target nobody finds. A campaign whose row is gone is plain text:
            there is nowhere to go. */}
        {campaign?.name && onOpenCampaign ? (
          <button
            type="button"
            onClick={() => onOpenCampaign(campaign)}
            className="block max-w-full truncate text-xs text-slate underline decoration-slate/30 underline-offset-2 transition-colors hover:text-plum hover:decoration-plum/60 mt-0.5"
          >
            {campaign.name}
          </button>
        ) : (
          <p className="text-xs text-slate mt-0.5 truncate">{campaign?.name || "Campaign removed"}</p>
        )}
        <p className="text-xs text-slate mt-1">{describeWindow(schedule)}</p>
        {nextRun && <p className="text-xs text-slate mt-0.5">Next one starts {nextRun}</p>}
        {/* Apricot means "something needs you". A campaign waiting to launch does not, so the
            waiting line stays slate and only real stoppages carry the warning colour. */}
        {note && (
          <p className={`text-xs mt-0.5 ${note.warn ? "text-apricot-deep" : "text-slate"}`}>{note.text}</p>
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
        {/* Absent rather than disabled: a greyed switch invites a hunt for what would enable
            it, and the line on the left already says what the campaign has to do first. */}
        {toggle && (
          <IconButton
            icon={toggle === "pause" ? PauseIcon : PlayIcon}
            onClick={() => onToggle(schedule)}
            loading={busy === "toggle"}
            disabled={!!busy}
            label={toggle === "pause" ? `Pause ${schedule.name}` : `Turn on ${schedule.name}`}
          />
        )}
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

/**
 * The one line under the schedule that says where this agent stands.
 *
 * ⚠️ IT COVERS THE ACTIVE CASES TOO, WHICH IT USED TO LEAVE BLANK. An agent can be switched on
 * while its campaign is not — someone paused the campaign in Ads Manager and the next read has
 * not happened yet — and a row that says nothing there reads as healthy while the next run is
 * going to stop it.
 *
 * ⚠️ A FINISHED CAMPAIGN NEEDS ITS OWN WORDS. `pausedLine` would call it "Starts when this
 * campaign goes live", which is a promise nothing can keep: `findWatchableCampaign` refuses
 * `completed` and `archived` for good.
 */
function describeState({ schedule, active, isLive, isFinished }) {
  if (isFinished) return { text: "The campaign finished, so this agent has stopped", warn: false };
  if (!active) {
    const text = pausedLine(schedule);
    return { text, warn: !text.startsWith("Starts when") };
  }
  if (!isLive) return { text: "Waiting for this campaign to run again", warn: false };
  return null;
}
