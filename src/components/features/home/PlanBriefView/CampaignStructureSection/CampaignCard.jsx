"use client";

const ROLE_STYLES = {
  test: { label: "Testing", style: "bg-amber-500/10 text-amber-600" },
  scale: { label: "Scaling", style: "bg-emerald-500/10 text-emerald-600" },
  combined: { label: "Campaign", style: "bg-sky/10 text-sky" },
};

export default function CampaignCard({ campaign }) {
  const role = ROLE_STYLES[campaign.campaign_role] || ROLE_STYLES.combined;
  const budgetDisplay = campaign.budget_cents
    ? `$${Math.round(campaign.budget_cents / 100)}/day`
    : `${campaign.budget_pct}%`;
  const adSetCount = campaign.ad_sets?.length || 0;
  const budgetLevel = campaign.budget_level === "campaign" ? "CBO" : "ABO";

  return (
    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-slate/5">
      <div className="flex items-center gap-2.5">
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${role.style}`}>
          {role.label}
        </span>
        <span className="text-[13px] text-ink/70">
          {adSetCount} ad set{adSetCount !== 1 ? "s" : ""} · {budgetLevel}
        </span>
      </div>
      <span className="text-[13px] font-medium text-ink/80">{budgetDisplay}</span>
    </div>
  );
}
