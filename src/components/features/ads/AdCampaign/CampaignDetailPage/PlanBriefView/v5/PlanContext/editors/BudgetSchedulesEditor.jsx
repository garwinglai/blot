"use client";

import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import PlanFieldModal from "../PlanFieldModal";
import {
  normalizeBudgetSchedules, budgetScheduleError,
  MAX_BUDGET_SCHEDULES, MAX_BUDGET_MULTIPLE,
} from "@/lib/ads/plan/budgetSchedules";
import BudgetScheduleRow from "./BudgetScheduleRow";

/**
 * Budget scheduling — the windows where Meta is allowed to spend more than the daily budget.
 *
 * ⚠️ IT IS AN INCREASE, AND THE FIELD SAYS SO IN DOLLARS. Meta stores "budget_value", an
 * amount ADDED to the daily budget for the window, and an owner reading "500" has no way to
 * tell whether the campaign spends $500 or $500 more. Every row states what the budget
 * BECOMES, computed from the campaign's own amount, so there is nothing to work out.
 *
 * ⚠️ A ROW THAT HAS REACHED META IS A RECORD, NOT A FIELD. Meta's budget_schedules edge
 * supports create and read only — no update, no delete — so a period booked at launch cannot
 * be taken back from here. Rendering it as an editable row would offer an edit that silently
 * does not land, which is the failure this whole pass exists to remove.
 */
export default function BudgetSchedulesEditor({
  isOpen, onClose, schedules, baseCents = 0, scope = "campaign", onSave,
}) {
  const [rows, setRows] = useSeedOnOpen(isOpen, normalizeBudgetSchedules(schedules));

  const pending = rows.filter((r) => !r.meta_id);
  const booked = rows.filter((r) => r.meta_id);
  const errors = pending.map((r) => budgetScheduleError(r, baseCents));
  const canSave = errors.every((e) => !e)
    && JSON.stringify(rows) !== JSON.stringify(normalizeBudgetSchedules(schedules));

  const setRow = (id, patch) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((list) => list.filter((r) => r.id !== id));
  const addRow = () => setRows((list) => [...list, {
    id: `bs_${Date.now()}`,
    start_date: "", end_date: "", value_cents: 0, meta_id: null,
  }]);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Budget scheduling"
      description={`Spend more than usual over a set window — a sale weekend, a launch day, Black Friday. Meta calls these high demand periods, and it will not take a period above ${MAX_BUDGET_MULTIPLE}× your daily budget.`}
      onSave={() => onSave(rows)}
      canSave={canSave}
    >
      {booked.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 text-[12px] font-medium text-slate">Already on Meta</p>
          <div className="space-y-1.5">
            {booked.map((r) => (
              <BudgetScheduleRow key={r.id} row={r} baseCents={baseCents} readOnly />
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-slate">
            Meta does not let a booked period be changed or removed through its API. Adjust these
            in Ads Manager.
          </p>
        </div>
      )}

      <div className="space-y-3">
        {pending.map((r, i) => (
          <BudgetScheduleRow
            key={r.id}
            row={r}
            baseCents={baseCents}
            error={errors[i]}
            onChange={(patch) => setRow(r.id, patch)}
            onRemove={() => removeRow(r.id)}
          />
        ))}
      </div>

      {rows.length === 0 && (
        <p className="text-[13px] leading-relaxed text-slate">
          Nothing scheduled. Your {scope === "adset" ? "ad set" : "campaign"} spends its daily
          budget every day until you change it.
        </p>
      )}

      {rows.length < MAX_BUDGET_SCHEDULES && (
        <button
          type="button"
          onClick={addRow}
          className="mt-3 cursor-pointer text-[12.5px] font-medium text-plum transition hover:underline"
        >
          Add a period
        </button>
      )}

      {baseCents > 0 && pending.length > 0 && (
        <p className="mt-4 text-[12px] leading-relaxed text-slate">
          Outside these windows the {scope === "adset" ? "ad set" : "campaign"} keeps spending
          its usual {money(baseCents)} a day.
        </p>
      )}
    </PlanFieldModal>
  );
}

/** Only used for the footnote; the rows do their own formatting. */
function money(cents) {
  const dollars = (Number(cents) || 0) / 100;
  return `$${dollars % 1 === 0 ? dollars.toLocaleString() : dollars.toFixed(2)}`;
}
