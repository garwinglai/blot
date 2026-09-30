"use client";

import { useState } from "react";
import BlotMark from "@/components/ui/BlotMark/BlotMark";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import ScheduleModal from "@/components/features/settings/SchedulerSection/ScheduleModal";
import DeleteAgentModal from "@/components/features/settings/SchedulerSection/DeleteAgentModal";
import { useSchedules } from "@/hooks/scheduler";
import { getUserTimeZone } from "@/lib/utils/timezone";
import { DEFAULT_AGENT_HOUR, DEFAULT_AGENT_MINUTE, DEFAULT_AGENT_NAME } from "@/lib/scheduler/agentDefaults";
import { TERMINAL_CAMPAIGN_STATUSES } from "@/lib/scheduler/watchableCampaign";
import { agentToggle } from "@/lib/scheduler/agentToggle";
import { describeAutoAgent } from "./autoAgentCopy";

/**
 * The agent watching this campaign, shown where the page ends and named where the owner is
 * already looking. Lives in the draft builder's footer AND on the live campaign's footer, so a
 * campaign imported straight from Meta can be given one without going to Settings.
 *
 * ⚠️ IT EXISTS BEFORE THIS IS CLICKED, on a plan Blot built. That makes it a STATUS that
 * happens to be editable rather than a call to action, which is the whole reason the monitoring
 * never got used when it lived in Settings behind a button nobody pressed. On an IMPORTED
 * campaign there is no plan and therefore no agent, so there the same control is genuinely an
 * offer, and the "Not set up" branch is the one that renders.
 *
 * ⚠️ IT WEARS BLOT'S OWN TINT, NOT THE BAR'S (owner call 2026-09-22). On `bg-paper` inside a
 * `bg-paper` bar it was a hairline rectangle that dogfooding walked straight past. Plum is the
 * accent this product reserves for "this belongs to Blot rather than to you", which is exactly
 * what this is, so the tint does the noticing without a badge, a glow or an animation.
 *
 * ⚠️ THE WORDS ARE THE SHORT ONES AND THE SENTENCE IS THE ACCESSIBLE NAME. On one line beside
 * the launch button a full sentence pushed the button around. See `describeAutoAgent`.
 */
/**
 * ⚠️ THE STATUS WORD REPLACED THE STATUS DOT, IT DOES NOT SIT BESIDE IT (owner call
 * 2026-09-23). A 6px dot was the only thing distinguishing a running agent from one that would
 * never run, and dogfooding walked straight into it. Keeping both would be two encodings of one
 * fact, which is how they drift.
 *
 * Sage is running. Apricot is anything that is not, whether it starts itself or needs a person,
 * because the owner's question is the same either way. Slate is a state with nothing left to do.
 */
const TONE_TEXT = {
  live: "text-sage-deep",
  waiting: "text-apricot-deep",
  paused: "text-apricot-deep",
  none: "text-slate",
  done: "text-slate",
};

/**
 * ⚠️ THE CAMPAIGN ROW, NOT FIVE LOOSE PROPS. What the pill says depends on the status, whether
 * the campaign ever reached Meta, and whether it ever went live, and every one of those arrived
 * as its own prop until the list stopped being readable. The two fallbacks stay separate because
 * only the draft builder needs them: a brand-new draft can be open before its row carries an id
 * or a name.
 */
export default function AutoAgentChip({ campaign = null, campaignEntityId = null, fallbackName = null }) {
  const { schedules, loading, createSchedule, updateSchedule, setActive, deleteSchedule } = useSchedules();
  const [open, setOpen] = useState(false);
  // ⚠️ TWO SEPARATE DIALOGS, NOT ONE INSIDE THE OTHER. Delete hands off by closing the edit
  // modal and opening the confirm, the same shape the Settings list uses. A confirm rendered
  // inside the edit modal would stack two backdrops and leave Escape ambiguous.
  const [confirming, setConfirming] = useState(false);

  const entityId = campaignEntityId || campaign?.id || null;
  if (!entityId) return null;

  /**
   * ⚠️ A LOADING LIST READS AS "NO AGENT", AND CLICKING THAT MAKES A SECOND ONE. `useSchedules`
   * is SWR, so the first paint has an empty array whether or not this campaign has an agent —
   * and the empty branch is an offer to create. Two agents on one campaign means two reports
   * and two charges every morning, for ever. The skeleton keeps the bar from jumping as well,
   * which a `return null` here would not.
   */
  if (loading) return <ChipSkeleton />;

  const status = campaign?.status || null;
  const isLive = status === "live";
  const isFinished = TERMINAL_CAMPAIGN_STATUSES.includes(status);
  const onMeta = !!campaign?.meta_campaign_id;
  const wentLiveAt = campaign?.went_live_at || null;
  const campaignName = campaign?.name || fallbackName || null;

  // The agent for THIS campaign. An owner can hold several agents across several campaigns and
  // the footer speaks only for the one it belongs to.
  const schedule = schedules.find((s) => s.campaign_entity_id === entityId) || null;
  const copy = describeAutoAgent(schedule, isLive, { isFinished, onMeta, wentLiveAt });
  // A finished campaign that never had an agent has nothing to say and draws nothing.
  if (!copy) return null;

  const { title, status: statusWord, detail, full, tone } = copy;
  const toggle = agentToggle(schedule, isLive);

  const submit = async (form) => {
    if (schedule) return updateSchedule(schedule.id, form);
    return createSchedule(form);
  };

  /**
   * ⚠️ A FINISHED CAMPAIGN'S AGENT IS A RECORD, NOT A CONTROL. `findWatchableCampaign` refuses
   * `completed` and `archived`, so every path out of this dialog would be a server error. It is
   * still worth drawing: it says what was watching this campaign while it ran.
   */
  if (tone === "done") {
    return (
      <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-slate/20 px-3 py-2 opacity-75" title={full}>
        <BlotMark size={15} />
        <Words title={title} status={statusWord} detail={detail} tone={tone} />
      </div>
    );
  }

  return (
    <>
      {/* The chat composer's rotating ring, clipped to a 2px band by the same
          content-box mask (see ComposerPill), so the agent reads as the one live
          thing in the footer. Colours come from the --glow-* custom properties,
          which globals.css sets per theme, so light and dark each get their own. */}
      <div className="relative flex min-w-0">
      <div
        className="pointer-events-none absolute -inset-[1.5px] rounded-[10px] p-[2px]"
        aria-hidden="true"
        style={{
          WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
          WebkitMaskComposite: "xor",
          maskComposite: "exclude",
        }}
      >
        <GlowEffect colors={GLOW_COLORS} mode="rotate" blur="none" duration={5} style={{ borderRadius: "10px" }} />
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative group flex min-w-0 items-center gap-2.5 rounded-lg border border-plum/25 bg-plum/[0.07] px-3 py-2 text-left transition-colors hover:border-plum/45 hover:bg-plum/[0.12] focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
        // The full sentence is the label. Naming the state twice (once here, once in a title
        // attribute) is how a screen reader ends up reading the row back as two rows.
        aria-label={`${title}: ${statusWord}. ${full}`}
      >
        <BlotMark size={15} />
        <Words title={title} status={statusWord} detail={detail} tone={tone} accent />
      </button>
      </div>

      <ScheduleModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Auto-agent"
        schedule={schedule}
        lockedCampaignName={campaignName || "This campaign"}
        isLive={isLive}
        wentLiveAt={wentLiveAt}
        toggle={toggle}
        onToggle={schedule ? () => setActive(schedule.id, !schedule.is_active) : null}
        defaults={{
          name: DEFAULT_AGENT_NAME,
          campaign_entity_id: entityId,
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

/**
 * The name, the state, and what the agent is doing about it.
 *
 * ⚠️ THE STATE IS A WORD ON THE TOP LINE, NOT A COLOUR ON THE BOTTOM ONE. It sits beside the
 * name because that is the line the eye lands on first, and the sentence underneath is then
 * free to say what the agent DOES rather than having to carry both jobs at once.
 */
function Words({ title, status, detail, tone, accent = false }) {
  return (
    <span className="min-w-0">
      <span className="flex items-baseline gap-1.5 text-[12px] font-semibold leading-tight">
        <span className={accent ? "text-plum" : "text-slate"}>{title}</span>
        <span className="text-slate/40" aria-hidden="true">·</span>
        <span className={TONE_TEXT[tone]}>{status}</span>
      </span>
      {/* ⚠️ TRUNCATES RATHER THAN WRAPS. This bar is pinned and shares its row with the button
          that launches the campaign; a second line here pushes that button off a narrow panel.
          The whole sentence is in the modal and the accessible name. */}
      <span className="block truncate text-[11px] leading-tight text-slate">{detail}</span>
    </span>
  );
}

/** Same footprint as the real pill, so the pinned bar does not reflow when the list lands. */
function ChipSkeleton() {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-slate/15 px-3 py-2" aria-hidden="true">
      <span className="h-[15px] w-[15px] shrink-0 animate-pulse rounded-full bg-slate/20" />
      <span className="min-w-0">
        <span className="block h-[11px] w-16 animate-pulse rounded bg-slate/20" />
        <span className="mt-1 block h-[10px] w-24 animate-pulse rounded bg-slate/15" />
      </span>
    </div>
  );
}
