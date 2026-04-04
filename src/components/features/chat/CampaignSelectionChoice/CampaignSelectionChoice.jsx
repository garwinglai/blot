"use client";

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

const STATUS_STYLES = {
  ACTIVE: "bg-emerald-500/10 text-emerald-600",
  PAUSED: "bg-amber-500/10 text-amber-600",
};

export default function CampaignSelectionChoice({ campaigns = [], onSelect, onCancel, disabled }) {
  if (!campaigns.length) return null;

  return (
    <div className="mt-4 flex flex-col gap-2">
      <div
        className="flex flex-col rounded-lg border border-slate/10 overflow-hidden"
        role="group"
        aria-label="Choose a campaign"
      >
        {campaigns.map((campaign, i) => {
          const status = campaign.status?.toUpperCase() || "ACTIVE";
          const statusClass = STATUS_STYLES[status] || STATUS_STYLES.ACTIVE;
          const spend = formatSpend(campaign.spend);
          const budget = formatBudget(campaign.daily_budget);

          return (
            <button
              key={campaign.id}
              type="button"
              onClick={() => !disabled && onSelect?.({ id: campaign.id, name: campaign.name })}
              disabled={disabled}
              className={`
                group w-full flex items-start gap-3 px-4 py-3.5 text-left
                transition-colors duration-150
                ${i > 0 ? "border-t border-slate/10" : ""}
                ${disabled ? "cursor-not-allowed opacity-70" : "hover:bg-slate/5 active:bg-slate/10"}
              `}
            >
              <span
                className="mt-0.5 shrink-0 w-4 h-4 rounded-full border border-slate/40 group-hover:border-slate/60 transition-colors"
                aria-hidden
              />
              <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                <span className="text-[15px] font-medium leading-snug text-ink truncate">
                  {campaign.name}
                </span>
                <div className="flex items-center gap-2 text-[13px] leading-snug text-slate">
                  <span className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${statusClass}`}>
                    {status}
                  </span>
                  {campaign.objective && <span>{campaign.objective}</span>}
                  {(spend || budget) && (
                    <span className="text-slate/60">{spend || budget}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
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
