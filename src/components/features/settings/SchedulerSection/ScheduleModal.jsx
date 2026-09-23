"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { getUserTimeZone } from "@/lib/utils/timezone";
import ScheduleForm from "./ScheduleForm";

/**
 * Create an agent, or edit one. One modal for both, so the two can't drift into
 * offering different fields or different rules — the form is shared, and so is the
 * validation behind it (validateScheduleInput runs on create and edit alike).
 *
 * ⚠️ THE TIMEZONE IS CAPTURED ON CREATE ONLY. It is the one moment we can know it:
 * the server runs in UTC and we keep no timezone on the account. On EDIT the stored
 * zone is kept rather than re-read from the browser — someone editing the wording of
 * an agent from an airport lounge is not asking for their 7am to move to Frankfurt.
 */
export default function ScheduleModal({
  isOpen,
  onClose,
  campaigns = [],
  schedule = null,
  onSubmit,
  // Opened from one campaign's plan: the subject is fixed and named rather than picked.
  lockedCampaignName = null,
  // Seeds a NEW agent's fields (the campaign it belongs to, the hour Blot defaults to), so a
  // campaign-scoped create does not open on an empty picker the owner has to answer twice.
  defaults = null,
  /**
   * Remove this agent altogether. Optional, and the CALLER opens the confirm step rather than
   * this modal nesting one inside itself.
   *
   * ⚠️ THERE IS DELIBERATELY NO PAUSE HERE (owner call 2026-09-22). A pause control read
   * "Turn back on" on every agent opened from a plan, because an agent waiting for its campaign
   * to launch is switched off — so the one button offered to a brand-new agent invited the owner
   * to turn on something that was never off, and that they cannot usefully start early anyway
   * (nothing can read a campaign that has not launched). Delete is the honest "I don't want
   * this". Pausing a genuinely RUNNING agent still lives on its row in Settings.
   */
  onDelete = null,
  // The heading. Defaults to the settings wording; the plan footer passes "Auto-agent" so the
  // modal is named the same thing as the control that opened it.
  title = null,
}) {
  const editing = !!schedule;
  const [form, setForm] = useState(() => (schedule ? fromSchedule(schedule) : { ...blank(), ...(defaults || {}) }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);


  const close = () => {
    if (saving) return;
    setError(null);
    onClose();
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSubmit(form);
      onClose();
    } catch (err) {
      // The server's own words. It knows why it refused — a campaign that went paused
      // between opening this and saving, say — and we don't.
      setError(err.message || "Couldn't save that agent");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title={title || (editing ? "Edit agent" : "New agent")}
      maxWidth="max-w-lg"
      showCloseButton
      footer={(
        <div className="flex items-center justify-between gap-2">
          {/* Delete sits on the far side of the bar from Save, because it is the one control
              here that is not an edit. It opens a confirm step of its own rather than acting. */}
          {onDelete && editing ? (
            <Button variant="danger-subtle" onClick={onDelete} disabled={saving}>Delete agent</Button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
            <Button onClick={submit} loading={saving} disabled={!form.name?.trim() || !form.campaign_entity_id}>
              {editing ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      )}
    >
      {/**
        * ⚠️ WHAT IT DOES, BEFORE WHEN IT DOES IT. Everything below this line is timing, and the
        * pill that opens this modal has room for a cadence and nothing else, so without a line
        * here the owner can set an agent up having never been told what one produces.
        *
        * The third clause is not filler. Approval before anything reaches Meta is the promise
        * this whole product rests on, and "an agent that watches my campaign" is exactly the
        * phrase that makes someone wonder whether it also acts on its own.
        */}
      <p className="mb-5 text-sm leading-relaxed text-slate">
        Blot monitors your campaign, tells you what changed and what to do next, and never
        changes anything on Meta without your approval.
      </p>

      <ScheduleForm value={form} onChange={setForm} campaigns={campaigns} lockedCampaignName={lockedCampaignName} />
      {error && <p className="mt-3 text-sm text-apricot-deep">{error}</p>}
    </Modal>
  );
}

/** A new agent's defaults: the morning report, both channels, their zone. */
function blank() {
  return {
    name: "",
    campaign_entity_id: "",
    cadence: "daily",
    weekday: 1,
    day_of_month: 1,
    hour: 7,
    minute: 0,
    timezone: getUserTimeZone() || "UTC",
    notify_in_app: true,
    notify_email: true,
  };
}

/**
 * An existing agent, as the form's fields.
 *
 * The day fields fall back to a sensible default rather than null: a daily agent has
 * no weekday stored, and switching it to weekly must land on a real day instead of an
 * empty picker the owner has to notice.
 */
function fromSchedule(s) {
  return {
    name: s.name || "",
    campaign_entity_id: s.campaign_entity_id || "",
    cadence: s.cadence || "daily",
    weekday: s.weekday ?? 1,
    day_of_month: s.day_of_month ?? 1,
    hour: s.hour ?? 7,
    minute: s.minute ?? 0,
    timezone: s.timezone || getUserTimeZone() || "UTC",
    notify_in_app: s.notify_in_app ?? true,
    notify_email: s.notify_email ?? true,
  };
}
