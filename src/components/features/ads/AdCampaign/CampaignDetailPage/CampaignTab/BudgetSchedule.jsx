"use client";

import { formatCurrency, formatDate } from "../shared";

export default function BudgetSchedule({ campaign }) {
  const budgetInfo = campaign.dailyBudget
    ? { type: "Daily", amount: formatCurrency(campaign.dailyBudget) }
    : campaign.lifetimeBudget
      ? { type: "Lifetime", amount: formatCurrency(campaign.lifetimeBudget) }
      : { type: "Not set", amount: "—" };

  const scheduleItems = [
    { label: "Budget Type", value: budgetInfo.type },
    { label: "Budget Amount", value: budgetInfo.amount },
    { label: "Budget Remaining", value: campaign.budgetRemaining ? formatCurrency(campaign.budgetRemaining) : "—" },
    { label: "Start Date", value: formatDate(campaign.startTime) },
    { label: "End Date", value: campaign.endTime ? formatDate(campaign.endTime) : "Ongoing" },
    { label: "Created", value: formatDate(campaign.createdTime) },
  ];

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Budget & Schedule</h2>
      <div className="bg-slate/5 rounded-xl p-4">
        <dl className="grid grid-cols-3 gap-4">
          {scheduleItems.map((item) => (
            <div key={item.label}>
              <dt className="text-xs text-slate mb-1">{item.label}</dt>
              <dd className="text-sm font-medium text-ink">{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
