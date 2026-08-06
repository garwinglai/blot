/**
 * editLedger — the recording ledger for MANUAL plan edits (BLOT-EDIT-LEDGER.md).
 *
 * Manual strategic edits accumulate here instead of firing a Blot turn each time.
 * The ledger dedupes by field: repeated edits to one field keep the ORIGINAL
 * `from` (the value before the first edit this session) and update `to`; an edit
 * that returns a field to its baseline drops the entry. A terminal status
 * (reanalyzed / denied) resets to a fresh `collecting` ledger on the next edit.
 *
 * Pure — the PATCH route wraps the result with plan_id + a timestamp and persists
 * it to conversations.metadata.edit_ledger.
 */

import { toDailyCents } from "@/lib/utils/budget";
import { pickCurrentCountry } from "@/lib/ads/plan/planEditTransforms";
import { getAdSetsFromPlan } from "@/lib/ads/draft";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

const dollars = (c) => `$${Math.round((Number(c) || 0) / 100)}`;

const dailyOf = (pd) =>
  pd?.daily_budget_cents ||
  toDailyCents(pd?.budget_cents || 0, pd?.budget_period || "daily", pd?.schedule?.duration_days || 14);

const budgetControlOf = (pd) =>
  (pd?.campaigns?.[0]?.budget_level || pd?.budget_level) === "adset" ? "ABO" : "CBO";

/**
 * The strategic fields the ledger tracks. Each `read` returns the DISPLAY string
 * for a plan_data, so a field changed iff read(before) !== read(after). Cosmetic
 * fields (tracking, identity, campaign name) are absent on purpose.
 */
export const LEDGER_FIELDS = [
  { field: "budget", label: "Budget", read: (pd) => `${dollars(dailyOf(pd))}/day` },
  { field: "budget_control", label: "Budget control", read: budgetControlOf },
  { field: "duration", label: "Schedule", read: (pd) => `${pd?.schedule?.duration_days || 14} days` },
  { field: "objective", label: "Objective", read: (pd) => String(pd?.objective || "SALES").replace("OUTCOME_", "") },
  { field: "margin", label: "Profit margin", read: (pd) => (pd?.margin_percent != null ? `${pd.margin_percent}%` : "unset") },
  // Unit price drives break-even; average order value is context only.
  { field: "price", label: "Unit price", read: (pd) => (pd?.price_cents != null ? dollars(pd.price_cents) : "unset") },
  { field: "aov", label: "Average order value", read: (pd) => (pd?.aov_cents != null ? dollars(pd.aov_cents) : "unset") },
  { field: "region", label: "Region", read: (pd) => pickCurrentCountry(pd) },
  {
    field: "lead_destination",
    label: "Lead destination",
    read: (pd) =>
      pd?.lead_conversion_location === "WEBSITE"
        ? "Website form"
        : pd?.lead_conversion_location === "INSTANT_FORM"
          ? "In-ad form"
          : "unset",
  },
  { field: "spend_cap", label: "Spend cap", read: (pd) => (pd?.spend_cap_cents ? dollars(pd.spend_cap_cents) : "No cap") },
  { field: "bid_strategy", label: "Bid strategy", read: (pd) => pd?.campaigns?.[0]?.bid_strategy || pd?.bid_strategy || "Automatic" },
  { field: "audience_type", label: "Audience", read: (pd) => pd?.audience?.type || "unset" },
  // How many ads the test runs. Sized off the budget (each ad needs enough daily
  // spend to deliver), so adding or removing one changes the split — which is
  // exactly what the re-review is for.
  {
    field: "ad_count",
    label: "Ads",
    read: (pd) => {
      const n = getAdAndAngleCounts(pd).adCount;
      return n > 0 ? String(n) : "unset";
    },
  },
];

const adSetAudience = (a) => {
  const t = a?.targeting || {};
  if (t.advantage_audience) return "Advantage+";
  const min = t.age_min ?? 18;
  const max = t.age_max ?? 65;
  const g = !(t.genders || []).length ? "all" : t.genders.includes(1) && !t.genders.includes(2) ? "men" : "women";
  return `${min}-${max}, ${g}`;
};

/**
 * Per-ad-set strategic fields the ledger tracks. `read` returns a content-
 * capturing DISPLAY string, so a field changed iff read differs (same rule as
 * the plan-level fields).
 */
export const AD_SET_LEDGER_FIELDS = [
  { field: "optimization_event", label: "optimization event", read: (a) => a?.optimization_event || "unset" },
  { field: "budget", label: "budget", read: (a) => (a?.budget_cents != null ? `$${Math.round(a.budget_cents / 100)}/day` : "unset") },
  {
    field: "destination",
    label: "destination",
    read: (a) => a?.conversion_location || (a?.destination_type === "ON_AD" ? "in-ad form" : a?.destination_type) || "unset",
  },
  { field: "geo", label: "region", read: (a) => a?.targeting?.geo_locations?.countries?.[0] || a?.targeting?.countries?.[0] || "unset" },
  { field: "audience", label: "audience", read: adSetAudience },
  { field: "interests", label: "interests", read: (a) => (a?.targeting?.interests || []).map((i) => i.name).join(", ") || "broad" },
  {
    field: "placements",
    label: "placements",
    read: (a) => ((a?.targeting?.publisher_platforms || []).length ? a.targeting.publisher_platforms.join(", ") : "automatic"),
  },
  { field: "languages", label: "languages", read: (a) => (a?.targeting?.locales || []).join(", ") || "all" },
  { field: "attribution", label: "attribution window", read: (a) => a?.attribution_window || "default" },
];

/**
 * Fold one edit (before → after plan_data) into the ledger. Handles plan-level
 * AND per-ad-set fields (keyed `field#index`). Only used for a strategic edit
 * (the caller gates on hasStrategicEdit).
 * @param {Object|null} existing — the current edit_ledger, if any
 * @returns {{ status: "collecting", entries: Array<{field,label,from,to}> }}
 */
export function mergeLedger(existing, before, after) {
  // A terminal ledger (reanalyzed/denied) resets — a new edit starts fresh.
  const active = existing && existing.status === "collecting" ? existing : null;
  const byField = new Map((active?.entries || []).map((e) => [e.field, { ...e }]));

  // Snapshot the plan_data as it stood BEFORE the first edit of this ledger, and
  // preserve it across appends. This is the source of truth the per-row Undo
  // restores from (buildLedgerRevert reads the baseline value for a field and
  // feeds it back through the edit transforms). Once the field is back to
  // baseline, the dedupe below (entry.from === entry.to) drops the row.
  const baseline = active?.baseline || before || {};

  // Dedupe by key: keep the baseline `from`, advance `to`; drop on net-zero.
  const apply = (key, label, b, a) => {
    if (b === a) return;
    if (byField.has(key)) {
      const entry = byField.get(key);
      entry.to = a;
      if (entry.from === entry.to) byField.delete(key);
    } else {
      byField.set(key, { field: key, label, from: b, to: a });
    }
  };

  for (const f of LEDGER_FIELDS) apply(f.field, f.label, f.read(before), f.read(after));

  // Per-ad-set fields, keyed by ad-set index. Added/removed ad sets are a
  // structural change surfaced separately (set_ad_set_count / add_ad_set), so we
  // only diff sets present in both.
  const beforeSets = getAdSetsFromPlan(before);
  const afterSets = getAdSetsFromPlan(after);
  const n = Math.min(beforeSets.length, afterSets.length);
  for (let i = 0; i < n; i++) {
    for (const f of AD_SET_LEDGER_FIELDS) {
      apply(`${f.field}#${i}`, `Ad set ${i + 1} · ${f.label}`, f.read(beforeSets[i]), f.read(afterSets[i]));
    }
  }

  return { status: "collecting", baseline, entries: [...byField.values()] };
}

/** Mark the ledger terminal (keeps entries for the confirmation display). */
export function clearLedger(ledger, status) {
  return { ...(ledger || {}), status, entries: ledger?.entries || [] };
}
