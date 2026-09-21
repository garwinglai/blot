"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { getUserTimeZone } from "@/lib/utils/timezone";
import ScheduleForm from "./ScheduleForm";

/**
 * Create a schedule.
 *
 * ⚠️ THE TIMEZONE IS CAPTURED HERE, FROM THE BROWSER, and stored on the row. It is
 * the only moment we can know it: the server runs in UTC and we keep no timezone on
 * the account. Captured once at creation rather than read per run, so the 7am someone
 * set in Los Angeles stays 7am in Los Angeles even if they open Blot in London.
 */
export default function ScheduleModal({ isOpen, onClose, campaigns, onCreate }) {
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const close = () => {
    if (saving) return;
    setForm(blank());
    setError(null);
    onClose();
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await onCreate(form);
      setForm(blank());
      onClose();
    } catch (err) {
      // The server's own words. It knows why it refused (a campaign that went
      // paused between opening this modal and saving, say) and we don't.
      setError(err.message || "Couldn't save that schedule");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="New scheduler"
      maxWidth="max-w-lg"
      showCloseButton
      footer={(
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={saving}>Cancel</Button>
          <Button onClick={submit} loading={saving} disabled={!form.name?.trim() || !form.campaign_entity_id}>
            Create
          </Button>
        </div>
      )}
    >
      <ScheduleForm value={form} onChange={setForm} campaigns={campaigns} />
      {error && <p className="mt-3 text-sm text-apricot-deep">{error}</p>}
    </Modal>
  );
}

/** A new schedule's defaults: the morning report, both channels, their zone. */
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
