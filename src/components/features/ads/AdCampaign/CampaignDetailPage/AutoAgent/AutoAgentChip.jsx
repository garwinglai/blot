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
 * The tone dot is deliberately the only colour: three states that read alike at a glance are
 * exactly the ones worth distinguishing, and the sentence beside it already says which.
 */
const TONE_DOT = {
  live: "bg-sage",
  waiting: "bg-apricot",
  paused: "bg-slate/50",
  none: "bg-slate/30",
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
  const { title, detail, tone } = describeAutoAgent(schedule, isLive);

  const submit = async (form) => {
    if (schedule) return updateSchedule(schedule.id, form);
    return createSchedule(form);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex min-w-0 items-center gap-2 rounded-lg border border-ink/10 bg-paper px-2.5 py-1.5 text-left transition-colors hover:border-plum/30 hover:bg-plum/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
        // The sentence is the label. Naming the state twice (once here, once in the title
        // attribute) is how a screen reader ends up reading the row back as two rows.
        aria-label={`${title}. ${detail}`}
      >
        <BlotMark size={14} />
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-[12px] font-medium leading-tight text-ink">{title}</span>
          {/* ⚠️ TRUNCATES RATHER THAN WRAPS. This bar is pinned and shares its row with the
              button that launches the campaign; a second line here pushes that button off a
              narrow panel. The full sentence is in the modal and the aria-label. */}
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
