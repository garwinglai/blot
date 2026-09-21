// Pure formatters for MetaSettingsCard. Turns the live Meta campaign object into
// rows, split by what a user can change as the campaign runs ("adjustable") vs.
// what's locked once the campaign is created. Budget amounts intentionally live
// on ObjectiveCard — this card carries the budget *structure*, not the dollars.

import { labelBidStrategy } from "@/lib/ads/plan/planBidStrategy";

// Meta returns a max-int sentinel for "no spend cap"; anything above any real
// cap means uncapped, so we hide the row rather than print a garbage number.
const NO_CAP_SENTINEL = 100_000_000_00; // $100M in cents

export function buildAdjustableRows(campaign) {
  const rows = [];
  rows.push({ label: "Status", value: formatStatus(campaign) });
  rows.push({ label: "Budget", value: formatBudget(campaign) });
  if (campaign.bidStrategy) {
    rows.push({ label: "Bidding", value: formatBidStrategy(campaign.bidStrategy) });
  }
  const cap = formatSpendCap(campaign.spendCap);
  if (cap) rows.push({ label: "Spend cap", value: cap });
  rows.push({ label: "Schedule", value: formatSchedule(campaign) });
  return rows;
}

export function buildLockedRows(campaign) {
  const rows = [];
  rows.push({
    label: "Special categories",
    value: campaign.specialAdCategories?.length
      ? campaign.specialAdCategories.map(titleCase).join(", ")
      : "None",
  });
  // Buying type only carries signal when it isn't the default auction.
  if (campaign.buyingType && campaign.buyingType !== "AUCTION") {
    rows.push({ label: "Buying type", value: titleCase(campaign.buyingType) });
  }
  return rows;
}

// Show what you set (configured), and surface Meta's effective state only when
// it diverges — e.g. you set it Active but Meta has it limited or paused.
function formatStatus(campaign) {
  const configured = campaign.configuredStatus;
  const effective = campaign.effectiveStatus;
  if (!configured && !effective) return null;
  const base = titleCase(configured || effective);
  if (effective && configured && effective !== configured) {
    return `${base} (${titleCase(effective)})`;
  }
  return base;
}

// Campaign-level budget = Advantage campaign budget (Meta splits it across ad
// sets). No campaign budget means each ad set holds its own.
function formatBudget(campaign) {
  if (!campaign.dailyBudget && !campaign.lifetimeBudget) return "Set per ad set";
  const type = campaign.dailyBudget ? "Daily" : "Lifetime";
  return `${type}, optimized across the campaign`;
}

// Named in one place, because this card sits beside the editor that sets it and the
// two disagreeing on what COST_CAP is called is worse than either name on its own.
function formatBidStrategy(strategy) {
  return strategy ? labelBidStrategy(strategy) : titleCase(strategy);
}

function formatSpendCap(spendCap) {
  if (!spendCap || spendCap >= NO_CAP_SENTINEL) return null;
  return formatMoney(spendCap);
}

function formatSchedule(campaign) {
  const end = formatDate(campaign.endTime);
  return end ? `Ends ${end}` : "Ongoing";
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
