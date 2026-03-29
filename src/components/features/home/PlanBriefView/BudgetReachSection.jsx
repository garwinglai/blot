"use client";

import { useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import MetricHighlight from "./MetricHighlight";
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

export default function BudgetReachSection({ plan, data, onUpdate }) {
  const pd = data || plan?.plan_data || {};
  const budget = pd.budget_display || "";
  const schedule = pd.schedule;
  const duration = schedule?.duration_days ? `${schedule.duration_days} days` : "Ongoing";

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [amount, setAmount] = useState(() => pd.budget_cents ? (pd.budget_cents / 100).toString() : "");
  const [cadence, setCadence] = useState(pd.budget_period || "daily");
  const [durationKey, setDurationKey] = useState(() => {
    const days = schedule?.duration_days?.toString();
    return DURATION_OPTIONS.some((o) => o.key === days) ? days : days ? "custom" : "14";
  });
  const [customDays, setCustomDays] = useState(() => schedule?.duration_days?.toString() || "");

  if (!budget && !editing) return null;

  function handleEdit() {
    setAmount(pd.budget_cents ? (pd.budget_cents / 100).toString() : "");
    setCadence(pd.budget_period || "daily");
    const days = schedule?.duration_days?.toString();
    setDurationKey(DURATION_OPTIONS.some((o) => o.key === days) ? days : days ? "custom" : "14");
    setCustomDays(schedule?.duration_days?.toString() || "");
    setEditing(true);
  }

  async function handleSave() {
    if (!onUpdate || saving) return;
    const dollars = parseFloat(amount);
    if (!dollars || dollars <= 0) return;

    const cents = Math.round(dollars * 100);
    const days = durationKey === "custom" ? parseInt(customDays) || 14 : parseInt(durationKey);

    setSaving(true);
    await onUpdate(
      {
        budget_cents: cents,
        budget_period: cadence,
        budget_display: formatBudgetDisplay(cents, cadence),
        schedule: { ...schedule, duration_days: days },
      },
      { regenerate: ["budget"] }
    );
    setSaving(false);
    setEditing(false);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-medium text-ink">Budget & Duration</h4>
        {!editing && (
          <button type="button" onClick={handleEdit} className="text-slate hover:text-ink transition-colors">
            <PencilSquareIcon className="w-4 h-4" />
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          <Input
            label="Budget amount ($)"
            type="number"
            min="1"
            step="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="50"
          />
          <div>
            <label className="block text-sm font-medium text-slate mb-1">Cadence</label>
            <SelectDropdown value={cadence} onChange={setCadence} options={CADENCE_OPTIONS} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate mb-1">Duration</label>
            <SelectDropdown value={durationKey} onChange={setDurationKey} options={DURATION_OPTIONS} />
            {durationKey === "custom" && (
              <Input
                type="number"
                min="1"
                className="mt-2"
                value={customDays}
                onChange={(e) => setCustomDays(e.target.value)}
                placeholder="Number of days"
              />
            )}
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-1.5 text-sm font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-1.5 text-sm font-medium rounded-lg text-slate hover:text-ink transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <MetricHighlight label="Budget" value={budget} />
          <MetricHighlight label="Duration" value={duration} />
        </div>
      )}
    </div>
  );
}
