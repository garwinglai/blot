"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useSchedules } from "@/hooks/scheduler";
import { useCampaigns } from "@/hooks/campaign";
import SchedulerEmpty from "./SchedulerEmpty";
import ScheduleRow from "./ScheduleRow";
import ScheduleModal from "./ScheduleModal";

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
  const { schedules, loading, createSchedule, setActive, deleteSchedule } = useSchedules();
  const { campaigns } = useCampaigns();
  const [modalOpen, setModalOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);

  // Only a live campaign can be watched — the server enforces it too, this just
  // keeps the picker from offering something it would then refuse.
  const liveCampaigns = (campaigns || []).filter(
    (c) => c.status === "live" && c.meta_campaign_id,
  );

  const withBusy = async (id, fn) => {
    setBusyId(id);
    try { await fn(); } catch (err) { console.error("[scheduler]", err.message); } finally { setBusyId(null); }
  };

  const remove = (schedule) => {
    // An agent is a standing instruction, and deleting one silently stops the
    // reports someone relies on. Cheap to recreate, so a confirm is enough.
    if (!window.confirm(`Delete "${schedule.name}"? Blot will stop reporting on this campaign.`)) return;
    withBusy(schedule.id, () => deleteSchedule(schedule.id));
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-medium text-ink">Auto Agent</h2>
          <p className="text-sm text-slate">Have Blot watch a campaign and report back</p>
        </div>
        <Button onClick={() => setModalOpen(true)} className="shrink-0">Create agent</Button>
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
              busy={busyId === s.id}
              onToggle={(sch) => withBusy(sch.id, () => setActive(sch.id, !sch.is_active))}
              onDelete={remove}
            />
          ))}
        </div>
      )}

      <ScheduleModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        campaigns={liveCampaigns}
        onCreate={createSchedule}
      />
    </div>
  );
}
