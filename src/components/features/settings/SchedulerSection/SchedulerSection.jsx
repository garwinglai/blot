"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useSchedules } from "@/hooks/scheduler";
import { useCampaigns } from "@/hooks/campaign";
import SchedulerEmpty from "./SchedulerEmpty";
import ScheduleRow from "./ScheduleRow";
import ScheduleModal from "./ScheduleModal";
import DeleteAgentModal from "./DeleteAgentModal";

/**
 * Settings > Auto Agent. The owner's standing instructions for what Blot watches.
 *
 * ⚠️ NOTHING WATCHES A CAMPAIGN UNLESS AN AGENT SAYS SO. The nightly sweep over
 * every live plan was removed, so this screen is the whole of Blot's attention. That
 * is why the empty state explains what an agent does rather than shrugging, and why
 * a paused row always says why it stopped.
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
  // null, or { mode: "create" } / { mode: "edit", schedule } / { mode: "delete", schedule }
  const [dialog, setDialog] = useState(null);
  // { id, action } — per action, so only the button pressed spins. See ScheduleRow.
  const [busy, setBusy] = useState(null);

  // Only a live campaign can be watched — the server enforces it too, this just
  // keeps the picker from offering something it would then refuse.
  const liveCampaigns = (campaigns || []).filter(
    (c) => c.status === "live" && c.meta_campaign_id,
  );

  /**
   * ⚠️ AN AGENT'S OWN CAMPAIGN IS ALWAYS IN ITS PICKER, live or not. Editing one that
   * watches a since-paused campaign would otherwise open on an empty picker, and the
   * owner would have to re-pick a campaign to change the time. The server still
   * refuses to MOVE an agent onto a campaign that isn't live.
   */
  const pickerCampaigns = (schedule) => {
    const own = schedule?.campaigns;
    if (!own || liveCampaigns.some((c) => c.id === own.id)) return liveCampaigns;
    return [...liveCampaigns, own];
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
        <SchedulerEmpty canCreate={liveCampaigns.length > 0} />
      ) : (
        <div>
          {schedules.map((s) => (
            <ScheduleRow
              key={s.id}
              schedule={s}
              busy={busyFor(s.id)}
              onEdit={(sch) => setDialog({ mode: "edit", schedule: sch })}
              onToggle={toggle}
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
