"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useSchedules } from "@/hooks/scheduler";
import { useCampaigns } from "@/hooks/campaign";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { TERMINAL_CAMPAIGN_STATUSES } from "@/lib/scheduler/watchableCampaign";
import SchedulerEmpty from "./SchedulerEmpty";
import ScheduleRow from "./ScheduleRow";
import ScheduleModal from "./ScheduleModal";
import DeleteAgentModal from "./DeleteAgentModal";

/**
 * Settings > Auto Agent. The owner's standing instructions for what Blot watches.
 *
 * ⚠️ NOTHING WATCHES A CAMPAIGN UNLESS AN AGENT SAYS SO. The nightly sweep over
 * every live plan was removed, so agents are the whole of Blot's attention. That is why
 * the empty state explains what an agent does rather than shrugging, and why a paused row
 * always says why it stopped.
 *
 * ⚠️ THIS IS NO LONGER WHERE AGENTS COME FROM. Blot creates one with every campaign plan and
 * the plan's own footer edits it, so most owners arrive here with rows already in place. This
 * screen is the list across all campaigns, and the only place a genuinely RUNNING agent can be
 * paused rather than deleted.
 *
 * ⚠️ THE CREATE BUTTON LIVES IN THE HEADER, IN ONE PLACE, ALWAYS. It used to sit in
 * the middle of the empty state and then jump to the corner the moment a first agent
 * existed — so the button moved the instant you used it, which is exactly when
 * someone is learning where things are. Naming the feature in code as "scheduler"
 * and in words as "Auto Agent" is deliberate: the table, the cron and the routes all
 * say schedule, and renaming plumbing to follow a label is churn with a migration
 * attached.
 */
export default function SchedulerSection() {
  const { schedules, loading, createSchedule, updateSchedule, setActive, deleteSchedule } = useSchedules();
  const { campaigns } = useCampaigns();
  // The only way from an agent to the campaign it watches. `navigateToCampaign` is the same
  // producer the notification bell and the chat cards use, so all three land on one panel.
  const { navigateToCampaign } = useWorkspace();
  // null, or { mode: "create" } / { mode: "edit", schedule } / { mode: "delete", schedule }
  const [dialog, setDialog] = useState(null);
  // { id, action } — per action, so only the button pressed spins. See ScheduleRow.
  const [busy, setBusy] = useState(null);

  /**
   * Any campaign that has not finished — the server applies the same rule, this just keeps the
   * picker from offering something it would then refuse.
   *
   * ⚠️ IT USED TO FILTER TO LIVE CAMPAIGNS AND THAT EMPTIED THE SCREEN. Blot now makes an agent
   * when it builds a plan, so the campaigns an owner most wants to watch are ones that have not
   * launched yet. Offering only live ones meant this picker was empty for anybody who had not
   * launched, on the screen whose whole job is setting up monitoring. An agent on a campaign
   * that is not live yet is created paused and starts itself at go-live.
   */
  const watchableCampaigns = (campaigns || []).filter(
    (c) => !TERMINAL_CAMPAIGN_STATUSES.includes(c.status),
  );

  /**
   * ⚠️ AN AGENT'S OWN CAMPAIGN IS ALWAYS IN ITS PICKER, whatever state it is in. Editing one
   * that watches a since-finished campaign would otherwise open on a picker missing the very
   * campaign it names, and the owner would have to re-pick one just to change the time. The
   * server still refuses to MOVE an agent onto a campaign that has finished.
   */
  const pickerCampaigns = (schedule) => {
    const own = schedule?.campaigns;
    if (!own || watchableCampaigns.some((c) => c.id === own.id)) return watchableCampaigns;
    return [...watchableCampaigns, own];
  };

  const toggle = async (schedule) => {
    setBusy({ id: schedule.id, action: "toggle" });
    try {
      await setActive(schedule.id, !schedule.is_active);
    } catch (err) {
      console.error("[scheduler]", err.message);
    } finally {
      setBusy(null);
    }
  };

  const busyFor = (id) => (busy?.id === id ? busy.action : null);

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-medium text-ink">Auto Agent</h2>
          <p className="text-sm text-slate">Have Blot watch a campaign and report back</p>
        </div>
        <Button onClick={() => setDialog({ mode: "create" })} className="shrink-0">Create agent</Button>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1].map((i) => <div key={i} className="h-16 rounded-lg bg-slate/10 animate-pulse" />)}
        </div>
      ) : schedules.length === 0 ? (
        <SchedulerEmpty canCreate={watchableCampaigns.length > 0} />
      ) : (
        <div>
          {schedules.map((s) => (
            <ScheduleRow
              key={s.id}
              schedule={s}
              busy={busyFor(s.id)}
              onEdit={(sch) => setDialog({ mode: "edit", schedule: sch })}
              onToggle={toggle}
              onOpenCampaign={(c) => navigateToCampaign(c.id, c.name)}
              onDelete={(sch) => setDialog({ mode: "delete", schedule: sch })}
            />
          ))}
        </div>
      )}

      {/* ⚠️ Keyed and mounted only while open, so the form starts from the agent being
          edited. A modal kept mounted holds the state of whatever was opened first,
          which is how an edit dialog ends up showing the previous agent's times. */}
      {(dialog?.mode === "create" || dialog?.mode === "edit") && (
        <ScheduleModal
          key={dialog.schedule?.id || "new"}
          isOpen
          schedule={dialog.schedule || null}
          campaigns={pickerCampaigns(dialog.schedule)}
          onClose={() => setDialog(null)}
          onSubmit={(form) => (
            dialog.mode === "edit" ? updateSchedule(dialog.schedule.id, form) : createSchedule(form)
          )}
        />
      )}

      {dialog?.mode === "delete" && (
        <DeleteAgentModal
          isOpen
          schedule={dialog.schedule}
          onClose={() => setDialog(null)}
          onConfirm={(sch) => deleteSchedule(sch.id)}
        />
      )}
    </div>
  );
}
