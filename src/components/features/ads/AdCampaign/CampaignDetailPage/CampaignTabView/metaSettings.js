// Pure formatters for MetaSettingsCard. Turns the live Meta campaign object into
// rows, split by what a user can change as the campaign runs ("adjustable") vs.
// what's locked once the campaign is created. Budget amounts intentionally live
// on ObjectiveCard — this card carries the budget *structure*, not the dollars.

// Meta returns a max-int sentinel for "no spend cap"; anything above any real
// cap means uncapped, so we hide the row rather than print a garbage number.
const NO_CAP_SENTINEL = 100_000_000_00; // $100M in cents

export function getDeliveryIssue(campaign) {
  if (!campaign.hasIssues || !campaign.issuesInfo?.length) return null;
  const first = campaign.issuesInfo[0];
  return (
    first.error_summary ||
    first.error_message ||
    "Meta flagged a delivery issue on this campaign."
  );
}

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

function formatBidStrategy(strategy) {
  const map = {
    LOWEST_COST_WITHOUT_CAP: "Lowest cost",
    LOWEST_COST_WITH_BID_CAP: "Lowest cost (bid cap)",
    COST_CAP: "Cost cap",
    LOWEST_COST_WITH_MIN_ROAS: "Min ROAS",
  };
  return map[strategy] || titleCase(strategy);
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
