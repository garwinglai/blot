"use client";

// Plain-language map of master Section 15 action types to user-facing
// labels. Anything unmapped renders the raw key — surfaces missing
// translations to the founder rather than silently dropping.
const ACTION_LABEL = {
  budget_scale_within_20pct: "Scale budget by ≤20%",
  add_creative_to_existing_adset: "Add new creatives",
  pause_underperforming_ad: "Pause underperforming ads",
  regenerate_plan_on_input_drift: "Regenerate the plan when inputs drift",
  change_offer: "Change the offer",
  edit_audience: "Edit the audience",
  change_landing_page: "Change the landing page",
  raise_price: "Raise the price",
  raise_margin: "Raise the margin",
  budget_change_over_20pct: "Change budget by >20%",
};

function label(key) {
  return ACTION_LABEL[key] || key;
}

export default function OwnershipCard({ ownership }) {
  if (!ownership) return null;
  const proactive = Array.isArray(ownership.blot_recommends_proactively)
    ? ownership.blot_recommends_proactively : [];
  const userOnly = Array.isArray(ownership.user_initiates_only)
    ? ownership.user_initiates_only : [];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Column title="Blot will recommend" items={proactive} />
      <Column title="You'll start these" items={userOnly} />
    </div>
  );
}

function Column({ title, items }) {
  return (
    <div className="rounded-md border border-slate/10 bg-paper px-3 py-2.5">
      <p className="text-[10px] uppercase tracking-wide text-slate/65 mb-1.5">{title}</p>
      <ul className="space-y-0.5">
        {items.map((k) => (
          <li key={k} className="text-[12px] text-ink/75">{label(k)}</li>
        ))}
      </ul>
    </div>
  );
}
