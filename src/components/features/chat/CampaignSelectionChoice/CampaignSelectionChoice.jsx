"use client";

import { ChoiceList, ChoiceRow, StatusDot } from "@/components/features/chat/ChoiceList";

function formatBudget(cents) {
  if (!cents) return null;
  const dollars = (parseInt(cents, 10) / 100).toFixed(0);
  return `$${dollars}/day`;
}

function formatSpend(cents) {
  if (!cents) return null;
  const dollars = (parseInt(cents, 10) / 100).toFixed(2);
  return `$${dollars} spent`;
}

export default function CampaignSelectionChoice({ campaigns = [], onSelect, onCancel, disabled }) {
  if (!campaigns.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <ChoiceList label="Choose a campaign">
        {campaigns.map((campaign) => {
          const spend = formatSpend(campaign.spend);
          const budget = formatBudget(campaign.daily_budget);

          return (
            <ChoiceRow
              key={campaign.id}
              title={campaign.name}
              disabled={disabled}
              onSelect={() => onSelect?.({ id: campaign.id, name: campaign.name })}
            >
              <span className="flex items-center gap-2 text-[13px] leading-snug text-slate">
                <StatusDot status={campaign.status} />
                {campaign.objective && <span>{campaign.objective}</span>}
                {(spend || budget) && (
                  <span className="text-slate/60">{spend || budget}</span>
                )}
              </span>
            </ChoiceRow>
          );
        })}
      </ChoiceList>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className={`self-start text-sm text-slate hover:text-ink transition-colors duration-150 ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
        >
          Never mind
        </button>
      )}
    </div>
  );
}
