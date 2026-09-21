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
export default function ScheduleModal({ isOpen, onClose, campaigns, schedule = null, onSubmit }) {
  const editing = !!schedule;
  const [form, setForm] = useState(() => (schedule ? fromSchedule(schedule) : blank()));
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
      title={editing ? "Edit agent" : "New agent"}
      maxWidth="max-w-lg"
      showCloseButton
      footer={(
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
          <Button onClick={submit} loading={saving} disabled={!form.name?.trim() || !form.campaign_entity_id}>
            {editing ? "Save" : "Create"}
          </Button>
        </div>
      )}
    >
      <ScheduleForm value={form} onChange={setForm} campaigns={campaigns} />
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
