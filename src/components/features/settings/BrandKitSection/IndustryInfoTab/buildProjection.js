import { lookupBenchmarkRaw, SOURCES } from "@/playbooks/industryObjectiveBenchmarks";
import { getBenchmarksKey } from "@/playbooks/industriesMeta";

const OBJ_TO_BENCH = {
  OUTCOME_SALES: "Conversions",
  OUTCOME_LEADS: "Lead Generation",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
};

function fmtN(n) {
  if (n == null || !isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  if (n < 1) return n.toFixed(1);
  return Math.round(n).toLocaleString();
}

function fmtCents(c) {
  if (c == null || !isFinite(c)) return "—";
  return `$${Math.round(c / 100).toLocaleString()}`;
}

function note(set, cell) {
  if (cell?.src) set.add(cell.src);
}

// Returns { ok, rows, sources, conf, missingMetrics } for the given
// (industry, objective, daily budget) combination. All projections come
// from real cited benchmarks in industryObjectiveBenchmarks.js — never
// extrapolated. Cells the source didn't publish are skipped, not faked.
export function buildProjection({
  industryLabel,
  objective,
  dailyCents,
  aovCents,
  marginPercent,
}) {
  if (!industryLabel || !objective) return { ok: false, reason: "missing_inputs" };

  const benchKey = getBenchmarksKey(industryLabel) ?? industryLabel;
  const cells = lookupBenchmarkRaw(benchKey, OBJ_TO_BENCH[objective] || objective);
  if (!cells) return { ok: false, reason: "no_data" };

  const ctr = cells.ctr_pct?.value;
  const cvr = cells.cvr_pct?.value;
  const cpm = cells.cpm_cents?.value;
  const cpc = cells.cpc_cents?.value;
  const cpa = cells.cpa_cents?.value;
  const cpl = cells.cpl_cents?.value;

  const used = new Set();
  const rows = [];
  const hasBudget = dailyCents > 0;

  rows.push({
    label: "Spend per day",
    value: hasBudget ? `$${Math.round(dailyCents / 100).toLocaleString()}` : "—",
  });

  let impressions = null;
  if (cpm && hasBudget) {
    impressions = Math.round((dailyCents / cpm) * 1000);
    note(used, cells.cpm_cents);
    rows.push({ label: "Impressions per day", value: fmtN(impressions) });
  }

  let clicks = null;
  if (impressions != null && ctr != null) {
    clicks = impressions * (ctr / 100);
    note(used, cells.ctr_pct);
  } else if (cpc && hasBudget) {
    clicks = dailyCents / cpc;
    note(used, cells.cpc_cents);
  }
  if (clicks != null) rows.push({ label: "Clicks per day", value: fmtN(clicks) });

  if (objective === "OUTCOME_SALES") {
    let salesPerDay = null;
    if (cpa && hasBudget) {
      salesPerDay = dailyCents / cpa;
      note(used, cells.cpa_cents);
    } else if (clicks != null && cvr != null) {
      salesPerDay = clicks * (cvr / 100);
      note(used, cells.cvr_pct);
    }
    const salesPerWeek = salesPerDay != null ? salesPerDay * 7 : null;
    if (salesPerWeek != null) rows.push({ label: "Sales per week", value: fmtN(salesPerWeek) });

    const costPerSale =
      cpa ?? (salesPerDay > 0 && hasBudget ? Math.round(dailyCents / salesPerDay) : null);
    if (costPerSale != null) {
      rows.push({ label: "Cost per sale", value: fmtCents(costPerSale) });
      if (cpa) note(used, cells.cpa_cents);
    }

    const hasEconomics = aovCents > 0 && marginPercent > 0;
    if (hasEconomics && costPerSale != null) {
      const grossPerSale = aovCents * (marginPercent / 100);
      const profitPerSale = Math.round(grossPerSale - costPerSale);
      rows.push({ label: "Profit per sale", value: fmtCents(profitPerSale), accent: true });
      const roas = aovCents / costPerSale;
      rows.push({ label: "Return on ad spend", value: `${roas.toFixed(1)}×` });
    } else if (cells.roas?.value) {
      rows.push({ label: "Return on ad spend", value: `${cells.roas.value.toFixed(1)}×`, accent: true });
      note(used, cells.roas);
    }
  } else if (objective === "OUTCOME_LEADS") {
    let leadsPerDay = null;
    if (cpl && hasBudget) {
      leadsPerDay = dailyCents / cpl;
      note(used, cells.cpl_cents);
    } else if (clicks != null && cvr != null) {
      leadsPerDay = clicks * (cvr / 100);
      note(used, cells.cvr_pct);
    }
    const leadsPerWeek = leadsPerDay != null ? leadsPerDay * 7 : null;
    if (leadsPerWeek != null) rows.push({ label: "Leads per week", value: fmtN(leadsPerWeek) });

    const costPerLead =
      cpl ?? (leadsPerDay > 0 && hasBudget ? Math.round(dailyCents / leadsPerDay) : null);
    if (costPerLead != null) {
      rows.push({ label: "Cost per lead", value: fmtCents(costPerLead), accent: true });
      if (cpl) note(used, cells.cpl_cents);
    }
  } else if (objective === "OUTCOME_TRAFFIC") {
    if (cpc) {
      rows.push({ label: "Cost per click", value: fmtCents(cpc), accent: true });
      note(used, cells.cpc_cents);
    }
  } else if (objective === "OUTCOME_AWARENESS") {
    if (cpm) {
      rows.push({ label: "Cost per 1k views (CPM)", value: fmtCents(cpm), accent: true });
      note(used, cells.cpm_cents);
    }
  }

  const populated = Object.values(cells).filter((c) => c != null);
  const lowConf = populated.some((c) => c?.conf === "low");
  const moderateConf = populated.some((c) => c?.conf === "moderate");
  const conf = lowConf ? "low" : moderateConf ? "moderate" : "high";

  const sources = Array.from(used).map((code) => ({ code, ...SOURCES[code] }));

  if (rows.length <= 1) return { ok: false, reason: "no_data" };

  return { ok: true, rows, sources, conf };
}

export function listAvailableObjectives(industryLabel) {
  if (!industryLabel) return [];
  const benchKey = getBenchmarksKey(industryLabel) ?? industryLabel;
  const out = [];
  for (const [key, benchName] of Object.entries(OBJ_TO_BENCH)) {
    const cells = lookupBenchmarkRaw(benchKey, benchName);
    if (cells && Object.values(cells).some((c) => c?.value != null)) out.push(key);
  }
  return out;
}
