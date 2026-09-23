"use client";

import { useState } from "react";
import BlotMark from "@/components/ui/BlotMark/BlotMark";
import ScheduleModal from "@/components/features/settings/SchedulerSection/ScheduleModal";
import DeleteAgentModal from "@/components/features/settings/SchedulerSection/DeleteAgentModal";
import { useSchedules } from "@/hooks/scheduler";
import { getUserTimeZone } from "@/lib/utils/timezone";
import { DEFAULT_AGENT_HOUR, DEFAULT_AGENT_MINUTE, DEFAULT_AGENT_NAME } from "@/lib/scheduler/agentDefaults";
import { describeAutoAgent } from "./autoAgentCopy";

/**
 * The agent watching this campaign, shown where the plan ends and named where the owner is
 * already looking.
 *
 * ⚠️ IT EXISTS BEFORE THIS IS CLICKED. Blot creates the agent with the plan, so this is a
 * STATUS that happens to be editable, not a call to action — which is the whole reason the
 * monitoring never got used when it lived in Settings behind a button nobody pressed.
 *
 * ⚠️ IT STILL RENDERS WHEN THERE IS NO AGENT. Creation is best-effort by design (a scheduler
 * failure must never cost a plan), so a plan CAN arrive without one, and the honest thing then
 * is an offer to set one up rather than a row that quietly isn't there. That branch is also the
 * whole recovery path for any plan built before this shipped.
 *
 * ⚠️ IT WEARS BLOT'S OWN TINT, NOT THE BAR'S (owner call 2026-09-22). On `bg-paper` inside a
 * `bg-paper` bar it was a hairline rectangle that dogfooding walked straight past. Plum is the
 * accent this product reserves for "this belongs to Blot rather than to you", which is exactly
 * what this is, so the tint does the noticing without a badge, a glow or an animation. It is
 * pitched one step above the bar and well below the launch button beside it: this is a status
 * worth seeing, not an action competing for the click.
 *
 * ⚠️ THE WORDS ARE THE SHORT ONES AND THE SENTENCE IS THE ACCESSIBLE NAME. On one line beside
 * the launch button a full sentence pushed the button around and read as a paragraph. See
 * `describeAutoAgent`, which returns both.
 */
/**
 * The dot is the only colour in the pill, and it carries the one thing the words no longer do:
 * whether a report is actually coming. Sage is running, apricot is waiting on launch, grey is
 * stopped. Small on purpose — a status light, not a badge.
 */
const TONE_DOT = {
  live: "bg-sage",
  waiting: "bg-apricot",
  paused: "bg-slate/50",
  none: "bg-slate/40",
};

export default function AutoAgentChip({ campaignEntityId, campaignName, isLive = false }) {
  const { schedules, createSchedule, updateSchedule, deleteSchedule } = useSchedules();
  const [open, setOpen] = useState(false);
  // ⚠️ TWO SEPARATE DIALOGS, NOT ONE INSIDE THE OTHER. Delete hands off by closing the edit
  // modal and opening the confirm, the same shape the Settings list uses. A confirm rendered
  // inside the edit modal would stack two backdrops and leave Escape ambiguous.
  const [confirming, setConfirming] = useState(false);

  if (!campaignEntityId) return null;

  // The agent for THIS campaign. An owner can hold several agents across several campaigns and
  // the footer speaks only for the one it belongs to.
  const schedule = schedules.find((s) => s.campaign_entity_id === campaignEntityId) || null;
  const { title, detail, full, tone } = describeAutoAgent(schedule, isLive);

  const submit = async (form) => {
    if (schedule) return updateSchedule(schedule.id, form);
    return createSchedule(form);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex min-w-0 items-center gap-2.5 rounded-lg border border-plum/25 bg-plum/[0.07] px-3 py-2 text-left transition-colors hover:border-plum/45 hover:bg-plum/[0.12] focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
        // The full sentence is the label. Naming the state twice (once here, once in a title
        // attribute) is how a screen reader ends up reading the row back as two rows.
        aria-label={`${title}. ${full}`}
      >
        {/* The mark and the status light sit together, so the pill has one visual anchor
            instead of two things to look at before the words start. */}
        <span className="relative shrink-0">
          <BlotMark size={15} />
          <span
            className={`absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-paper ${TONE_DOT[tone]}`}
            aria-hidden="true"
          />
        </span>
        <span className="min-w-0">
          <span className="block text-[12px] font-semibold leading-tight text-plum">{title}</span>
          {/* ⚠️ TRUNCATES RATHER THAN WRAPS. This bar is pinned and shares its row with the
              button that launches the campaign; a second line here pushes that button off a
              narrow panel. The whole sentence is in the modal and the accessible name. */}
          <span className="block truncate text-[11px] leading-tight text-slate">{detail}</span>
        </span>
      </button>

      <ScheduleModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Auto-agent"
        schedule={schedule}
        lockedCampaignName={campaignName || "This campaign"}
        defaults={{
          name: DEFAULT_AGENT_NAME,
          campaign_entity_id: campaignEntityId,
          hour: DEFAULT_AGENT_HOUR,
          minute: DEFAULT_AGENT_MINUTE,
          timezone: getUserTimeZone() || "UTC",
        }}
        onSubmit={submit}
        onDelete={schedule ? () => { setOpen(false); setConfirming(true); } : null}
      />

      <DeleteAgentModal
        isOpen={confirming}
        // The confirm names the campaign off the row, and a footer-opened agent's row carries
        // the campaign it was joined to. Fall back to the name this chip was given.
        schedule={schedule ? { ...schedule, campaigns: schedule.campaigns || { name: campaignName } } : null}
        onClose={() => setConfirming(false)}
        onConfirm={(s) => deleteSchedule(s.id)}
      />
    </>
  );
}
