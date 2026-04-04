"use client";

import { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import Input from "@/components/ui/Input/Input";
import SelectDropdown from "@/components/ui/SelectDropdown/SelectDropdown";
import { formatBudgetDisplay } from "@/lib/utils/budget";

const CADENCE_OPTIONS = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
];

const DURATION_OPTIONS = [
  { key: "7", label: "7 days" },
  { key: "14", label: "14 days" },
  { key: "30", label: "30 days" },
  { key: "60", label: "60 days" },
  { key: "90", label: "90 days" },
  { key: "custom", label: "Custom" },
];

export default function BudgetEditModal({ open, onClose, plan, data, onUpdate }) {
  const pd = data || plan?.plan_data || {};
  const schedule = pd.schedule;

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState("daily");
  const [durationKey, setDurationKey] = useState("14");
  const [customDays, setCustomDays] = useState("");

  // Reset form state when modal opens
  useEffect(() => {
    if (!open) return;
    setAmount(pd.budget_cents ? (pd.budget_cents / 100).toString() : "");
    setCadence(pd.budget_period || "daily");
    const days = schedule?.duration_days?.toString();
    setDurationKey(DURATION_OPTIONS.some((o) => o.key === days) ? days : days ? "custom" : "14");
    setCustomDays(schedule?.duration_days?.toString() || "");
    setError(null);
  }, [open]);

  async function handleSave() {
    if (!onUpdate || saving) return;
    const dollars = parseFloat(amount);
    if (!dollars || dollars <= 0) return;

    const cents = Math.round(dollars * 100);
    const days = durationKey === "custom" ? parseInt(customDays) || 14 : parseInt(durationKey);

    setSaving(true);
    setError(null);
    try {
      await onUpdate(
        {
          budget_cents: cents,
          budget_period: cadence,
          budget_display: formatBudgetDisplay(cents, cadence),
          schedule: { ...schedule, duration_days: days },
        },
        { regenerate: ["budget"] }
      );
      onClose();
    } catch (err) {
      setError(err.message || "Failed to save budget");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen={open} onClose={onClose} title="Edit Budget" showCloseButton>
      <div className="space-y-3">
        <Input label="Budget amount ($)" type="number" min="1" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50" />
        <div>
          <label className="block text-sm font-medium text-slate mb-1">Cadence</label>
          <SelectDropdown value={cadence} onChange={setCadence} options={CADENCE_OPTIONS} />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate mb-1">Duration</label>
          <SelectDropdown value={durationKey} onChange={setDurationKey} options={DURATION_OPTIONS} />
          {durationKey === "custom" && (
            <Input type="number" min="1" className="mt-2" value={customDays} onChange={(e) => setCustomDays(e.target.value)} placeholder="Number of days" />
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={handleSave} disabled={saving}
            className="px-4 py-1.5 text-sm font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors disabled:opacity-50">
            {saving ? "Saving..." : "Save"}
          </button>
          <button type="button" onClick={onClose}
            className="px-4 py-1.5 text-sm font-medium rounded-lg text-slate hover:text-ink transition-colors">
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
