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
  // Pause or restart this agent. Optional: the settings list has its own row switch, so it
  // passes nothing and this footer stays a plain Cancel / Save.
  onToggleActive = null,
  // The heading. Defaults to the settings wording; the plan footer passes "Auto-agent" so the
  // modal is named the same thing as the control that opened it.
  title = null,
}) {
  const editing = !!schedule;
  const [form, setForm] = useState(() => (schedule ? fromSchedule(schedule) : { ...blank(), ...(defaults || {}) }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [toggling, setToggling] = useState(false);
  const active = schedule ? schedule.is_active : true;

  const close = () => {
    if (saving) return;
    setError(null);
    onClose();
  };

  /**
   * ⚠️ THE ERROR STAYS IN THE MODAL RATHER THAN CLOSING IT. Pausing an agent can be refused
   * for reasons the owner can act on, and a modal that shuts on failure leaves them believing
   * it worked. Same rule the save below follows.
   */
  const toggle = async () => {
    if (!onToggleActive) return;
    setToggling(true);
    setError(null);
    try {
      await onToggleActive(!active);
      onClose();
    } catch (err) {
      setError(err.message || "Couldn't change that agent");
    } finally {
      setToggling(false);
    }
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
          {/* Pause sits apart from Save, on the far side of the bar: it is the one control here
              that changes what Blot does without changing what the form says. */}
          {onToggleActive && editing ? (
            <Button variant="ghost" onClick={toggle} loading={toggling} disabled={saving}>
              {active ? "Pause" : "Turn back on"}
            </Button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={close} disabled={saving || toggling}>Cancel</Button>
            <Button onClick={submit} loading={saving} disabled={toggling || !form.name?.trim() || !form.campaign_entity_id}>
              {editing ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      )}
    >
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
