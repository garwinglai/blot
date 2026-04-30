"use client";

// Campaign-level Meta config — the values you'd see in Meta Ads Manager when
// viewing campaign settings. Read-only here; edits flow through plan changes.
export default function MetaSettingsCard({ campaign }) {
  const rows = buildSettingsRows(campaign);

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-2">Meta settings</h2>
      <div className="rounded-xl border border-slate/10 bg-paper px-5 py-4">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
          {rows.map(({ label, value }) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <dt className="text-[12px] text-slate/70 shrink-0">{label}</dt>
              <dd className="text-[13px] text-ink text-right tabular-nums">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function buildSettingsRows(campaign) {
  const rows = [];

  rows.push({ label: "Status", value: formatStatus(campaign.status, campaign.effectiveStatus) });
  rows.push({ label: "Buying type", value: titleCase(campaign.buyingType) });
  rows.push({ label: "Bid strategy", value: formatBidStrategy(campaign.bidStrategy) });

  if (campaign.dailyBudget) {
    rows.push({ label: "Daily budget", value: formatMoney(campaign.dailyBudget) });
  }
  if (campaign.lifetimeBudget) {
    rows.push({ label: "Lifetime budget", value: formatMoney(campaign.lifetimeBudget) });
  }
  if (campaign.spendCap) {
    rows.push({ label: "Spend cap", value: formatMoney(campaign.spendCap) });
  }
  if (campaign.budgetRemaining != null) {
    rows.push({ label: "Budget remaining", value: formatMoney(campaign.budgetRemaining) });
  }

  rows.push({
    label: "Special categories",
    value: campaign.specialAdCategories?.length
      ? campaign.specialAdCategories.map(titleCase).join(", ")
      : "None",
  });

  rows.push({ label: "Start", value: formatDate(campaign.startTime) });
  rows.push({ label: "End", value: formatDate(campaign.endTime) });

  if (campaign.pacingType?.length) {
    rows.push({ label: "Pacing", value: campaign.pacingType.map(titleCase).join(", ") });
  }

  return rows;
}

function formatStatus(status, effective) {
  if (!status && !effective) return null;
  return effective ? `${titleCase(status || "")} (${titleCase(effective)})`.trim() : titleCase(status);
}

function formatBidStrategy(strategy) {
  if (!strategy) return null;
  const map = {
    LOWEST_COST_WITHOUT_CAP: "Lowest cost",
    LOWEST_COST_WITH_BID_CAP: "Lowest cost (bid cap)",
    COST_CAP: "Cost cap",
    LOWEST_COST_WITH_MIN_ROAS: "Min ROAS",
  };
  return map[strategy] || titleCase(strategy);
}

function titleCase(str) {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .split(/[_\s]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatMoney(cents) {
  return `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
