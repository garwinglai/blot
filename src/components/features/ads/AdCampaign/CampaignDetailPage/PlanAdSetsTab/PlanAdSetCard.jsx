"use client";

/**
 * One ad set in the plan wizard — read display of the settings that matter most
 * before launch. The destination badge is the headline: Meta puts conversion
 * location on the ad set, so this is where "Instant Form vs website" lives, and
 * two cards in one campaign can differ. Full editing (add/split, audience, bid,
 * placements) lands in the next slice; this shows the current shape truthfully.
 */
export default function PlanAdSetCard({ adSet, destination, index }) {
  const name = adSet?.name || adSet?.role || `Ad set ${index + 1}`;
  const isForm = destination === "INSTANT_FORM";

  return (
    <div className="rounded-lg border border-slate/20 bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-ink truncate">{name}</span>
        <span
          className={`shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded ${
            isForm ? "text-plum bg-plum/[0.08]" : "text-ink bg-slate/10"
          }`}
        >
          {isForm ? "Instant Form" : "Website"}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
        <Row label="Audience" value={audienceSummary(adSet)} />
        <Row label="Budget" value={budgetSummary(adSet)} />
        <Row label="Optimizing for" value={optimizationSummary(adSet, isForm)} />
        <Row label="Leads land" value={isForm ? "In the ad (form)" : "On your website"} />
      </dl>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div>
      <dt className="text-slate/60">{label}</dt>
      <dd className="text-ink mt-0.5">{value}</dd>
    </div>
  );
}

function audienceSummary(adSet) {
  const t = adSet?.targeting || {};
  if (t.custom_locations?.length) return "Near your location";
  if (t.regions?.length) return `${t.regions.length} region${t.regions.length === 1 ? "" : "s"}`;
  const countries = t.countries?.length ? t.countries : ["US"];
  return countries.join(", ");
}

function budgetSummary(adSet) {
  if (typeof adSet?.budget_cents === "number" && adSet.budget_cents > 0) {
    return `$${(adSet.budget_cents / 100).toFixed(2)}/day`;
  }
  if (typeof adSet?.budget_split_pct === "number") return `${adSet.budget_split_pct}% of budget`;
  return "Shared with campaign";
}

function optimizationSummary(adSet, isForm) {
  const goal = adSet?.optimization_goal;
  if (goal === "LEAD_GENERATION" || isForm) return "Leads";
  if (goal === "OFFSITE_CONVERSIONS") return "Conversions";
  if (goal === "LINK_CLICKS") return "Clicks";
  return goal ? goal.replace(/_/g, " ").toLowerCase() : "Leads";
}
