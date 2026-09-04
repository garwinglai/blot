"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/utils/money";
import { useMoney } from "@/contexts/CurrencyContext";

export default function AdvancedDetails({ vm, v5, auditLog }) {
  const [tab, setTab] = useState("reasoning");
  if (!vm && !v5) return null;

  // Strategist-v5 plans expose the new flat surfaces (decisionNotes, campaigns,
  // CPA math) on `v5`. Older v4 plans only have `vm`. Each tab picks the
  // richer source when available; v4 path stays untouched for legacy plans
  // still on disk.
  const useV5 = !!v5 && (Array.isArray(v5.campaigns) && v5.campaigns.length > 0
    || (v5.decisionNotes?.length ?? 0) > 0
    || v5.targetCpaCents != null);

  return (
    <details className="group rounded-xl border border-slate/15 [&_summary::-webkit-details-marker]:hidden">
      <summary className="cursor-pointer flex items-center justify-between px-4 py-3 list-none">
        <span className="text-[13px] font-medium text-ink">Advanced details</span>
        <span className="text-slate text-[11px] group-open:rotate-180 transition-transform">▾</span>
      </summary>

      <div className="border-t border-slate/15">
        <div className="flex border-b border-slate/15 text-[12px] overflow-x-auto">
          <TabButton active={tab === "reasoning"} onClick={() => setTab("reasoning")}>Reasoning</TabButton>
          <TabButton active={tab === "history"} onClick={() => setTab("history")}>Change history</TabButton>
          <TabButton active={tab === "meta"} onClick={() => setTab("meta")}>Meta hierarchy</TabButton>
        </div>
        <div className="p-4">
          {tab === "reasoning" && (useV5 ? <ReasoningTabV5 v5={v5} /> : <ReasoningTab vm={vm} />)}
          {tab === "history" && <HistoryTab auditLog={auditLog} />}
          {tab === "meta" && (useV5 ? <MetaTabV5 v5={v5} /> : <MetaTab vm={vm} />)}
        </div>
      </div>
    </details>
  );
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-4 py-2.5 -mb-px border-b-2 transition-colors ${
        active ? "border-plum text-ink font-medium" : "border-transparent text-slate hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

// ── Reasoning tab — agency-strategist language ────────────────────────

function fmtDollarsFromCents(cents, currency = "USD") {
  if (cents == null) return "—";
  return formatMoney(cents, currency, { precision: "whole" });
}

function decisionTitle(entry, currency = "USD") {
  const out = entry.output;
  switch (entry.key) {
    case "objective": {
      if (out === "OUTCOME_SALES") return "Sales objective";
      if (out === "OUTCOME_LEADS") return "Leads objective";
      if (out === "OUTCOME_APP_PROMOTION") return "App promotion objective";
      return `${out} objective`;
    }
    case "target_cpa_cents":
      return `Target cost per sale: ${fmtDollarsFromCents(out, currency)}`;
    case "ad_set_count": {
      const count = out?.count ?? out;
      if (count === 2) return "2 ad sets — prospecting + retention";
      return "1 ad set — prospecting only";
    }
    case "optimization_event":
      return `${labelEvent(out)} as conversion event`;
    case "optimization_goal":
      return `Optimization goal: ${optGoalLabelTitle(out)}`;
    case "ads_per_ad_set": {
      // Phase 4 builders use this single key with output shape:
      // { prospecting: N, retention: N | null }
      if (out && typeof out === "object") {
        const p = out.prospecting ?? null;
        const r = out.retention ?? null;
        if (p != null && r != null) return `${p} prospecting ads, ${r} retention ads`;
        if (p != null) return `${p} ads in prospecting ad set`;
        if (r != null) return `${r} ads in retention ad set`;
      }
      if (typeof out === "number") return `${out} ads per ad set`;
      return "Ad volume per ad set";
    }
    case "ads_per_ad_set.prospecting":
      return `${out} ads in prospecting ad set`;
    case "ads_per_ad_set.retention":
      return `${out} ads in retention ad set`;
    case "constraint_regime":
      return out === "STANDARD" ? "Standard delivery (no Special Ad Category)" : "Special Ad Category restrictions";
    case "bid_strategy":
      return `Bid strategy: ${labelBidStrategy(out)}`;
    default:
      // Last-resort fallback — never leak a snake_case schema slug to the
      // user. Convert "some_unknown_key" → "Some unknown key" so it reads
      // like a label even when an unmapped key slips through.
      return humanizeSlug(entry.key);
  }
}

function humanizeSlug(slug) {
  if (!slug) return "";
  // Drop trailing units like "_cents", strip dotted suffixes, then sentence-case.
  return slug
    .replace(/_cents$/, "")
    .replace(/\./g, " ")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

function optGoalLabelTitle(g) {
  if (g === "OFFSITE_CONVERSIONS") return "Conversions";
  if (g === "LEAD_GENERATION") return "Lead generation";
  if (g === "QUALITY_LEAD") return "Quality leads";
  if (g === "APP_INSTALLS") return "App installs";
  if (g === "VALUE") return "Value";
  return g;
}

function labelEvent(event) {
  if (event === "PURCHASE") return "Purchase";
  if (event === "ADD_TO_CART") return "Add-to-cart";
  if (event === "VIEW_CONTENT") return "View content";
  if (event === "LEAD") return "Lead";
  if (event === "INSTALL") return "App install";
  if (event === "LINK_CLICK") return "Link click";
  return event;
}

function labelBidStrategy(s) {
  if (s === "LOWEST_COST_WITHOUT_CAP") return "Lowest cost (no cap)";
  if (s === "LOWEST_COST_WITH_BID_CAP") return "Lowest cost (with cap)";
  if (s === "COST_CAP") return "Cost cap";
  return s;
}

function decisionWhy(entry, vm, currency = "USD") {
  const cohort = vm.cohort || {};
  const econ = vm.economics || {};

  switch (entry.key) {
    case "objective":
      if (entry.reason_code === "sales_with_pixel") return "Pixel connected, sales-intent intake.";
      if (entry.reason_code === "leads_with_form") return "Lead form connected, leads-intent intake.";
      if (entry.reason_code === "app_install") return "App install or in-app event optimization.";
      return readableReason(entry.reason_code);
    case "target_cpa_cents": {
      const inputs = entry.inputs || {};
      // inputs.aov_cents here is the per-order revenue (unit price by default) —
      // the break-even base, not the basket AOV. Label it honestly.
      const revenue = inputs.aov_cents != null ? formatMoney(inputs.aov_cents, currency, { precision: "whole" }) : null;
      const margin = inputs.margin_percent != null ? `${inputs.margin_percent}% margin` : null;
      const buffer = inputs.buffer_pct != null ? `${Math.round((1 - inputs.buffer_pct) * 100)}% of gross profit per sale` : null;
      const parts = [revenue && `${revenue} revenue/order`, margin, buffer].filter(Boolean);
      if (parts.length) return `${parts.join(" × ")}. Reserves contribution buffer.`;
      return "Set so each sale clears margin after ad cost.";
    }
    case "ad_set_count": {
      const count = entry.output?.count ?? entry.output;
      if (count === 2 && cohort.size && cohort.repeatRate != null) {
        return `${cohort.size.toLocaleString()}-customer cohort, ${Math.round(cohort.repeatRate * 100)}% repeat rate. Retention economically justified.`;
      }
      if (count === 1 && entry.reason_code === "no_cohort") {
        return "No cohort signal yet. Focused prospecting until past customers accumulate.";
      }
      return readableReason(entry.reason_code);
    }
    case "optimization_event": {
      const weekly = econ.projectedWeeklyConversions;
      if (entry.reason_code === "weekly_conv_above_50" && weekly) {
        return `${weekly} sales per week clears Meta's 50-event learning threshold.`;
      }
      if (entry.reason_code === "no_pixel_fallback") {
        return "No pixel connected. Cascading to Link Click until the pixel fires.";
      }
      if (entry.reason_code === "insufficient_purchase_volume") {
        return "Budget can't support enough purchases for Meta to learn. Optimizing on a higher-funnel event.";
      }
      return readableReason(entry.reason_code);
    }
    case "optimization_goal": {
      if (entry.reason_code === "crm_quality_signal_available") {
        return "CRM-qualified leads available. Higher signal quality at slight volume trade-off.";
      }
      if (entry.reason_code === "standard_lead") {
        return "Optimizing on standard lead events. Best balance of volume and quality without CRM signal.";
      }
      return readableReason(entry.reason_code);
    }
    case "ads_per_ad_set":
    case "ads_per_ad_set.prospecting":
    case "ads_per_ad_set.retention": {
      if (entry.reason_code === "budget_signal_tier") {
        return "Daily budget per ad set determines how many ads can clear Meta's per-ad spend floor.";
      }
      if (entry.reason_code === "small_audience_concentrated") {
        return "Smaller audience. Fewer ads avoids burning the cohort with high frequency.";
      }
      if (entry.reason_code === "budget_tier_250_500") {
        return "Mid-budget tier. Enough creative diversity for Meta's algorithm without over-fragmenting spend.";
      }
      return readableReason(entry.reason_code);
    }
    case "constraint_regime":
      if (entry.output === "STANDARD") {
        return "Industry doesn't trigger Meta's housing, employment, credit, or social-issues categories.";
      }
      return "Industry triggers SAC. Lookalikes off, age locked 18-65, Advantage+ audience forced on.";
    case "bid_strategy":
      if (entry.output === "LOWEST_COST_WITHOUT_CAP") {
        return "Lowest cost without cap. Required for Advantage+ campaign budget qualification.";
      }
      return readableReason(entry.reason_code);
    default:
      return readableReason(entry.reason_code);
  }
}

function readableReason(code) {
  if (!code) return "";
  return code.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) + ".";
}

function buildReasoningSummary(entries, vm, currency = "USD") {
  return entries
    .map((e) => `${decisionTitle(e, currency)}\n  ${decisionWhy(e, vm, currency)}`)
    .join("\n\n");
}

function ReasoningTab({ vm }) {
  const { currency } = useMoney();
  const entries = vm.audit;
  if (!entries?.length) return <p className="text-[12px] text-slate">No audit entries.</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-slate">{entries.length} decisions</p>
        <CopyButton text={buildReasoningSummary(entries, vm, currency)} label="Copy summary" />
      </div>
      <div className="rounded-lg border border-slate/15 bg-paper divide-y divide-slate/10">
        {entries.map((e, i) => (
          <div key={i} className="px-4 py-3">
            <p className="text-[13px] font-medium text-ink leading-snug">{decisionTitle(e)}</p>
            <p className="text-[12px] text-ink/65 leading-relaxed mt-1">{decisionWhy(e, vm, currency)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Change history tab — live read from campaign_plans.audit_log ───────

// Reads the plan's audit_log JSONB array (master §25 wire map). Each
// entry already carries timestamp + type + actor metadata; this tab
// renders newest-first with type-aware formatting.
const ACTOR_OF_TYPE = {
  timeline_reshape: "blot",
  angle_backfill_pre_push: "blot",
  user_override: "user",
  plan_regeneration: "blot",
};

function relativeTime(iso) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const days = Math.floor(ms / (24 * 60 * 60 * 1000));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function describeEntry(e) {
  if (e.type === "timeline_reshape") {
    return {
      title: `Timeline reshape — ${e.action_type || "user action"}`,
      note: e.superseded_count ? `${e.superseded_count} future checkpoint(s) superseded.` : null,
    };
  }
  if (e.type === "angle_backfill_pre_push") {
    return { title: "Angles + hooks frozen pre-push", note: e.frozen_count ? `${e.frozen_count} entries.` : null };
  }
  if (e.type === "plan_regeneration") {
    return { title: "Plan regenerated", note: e.reason || null };
  }
  return { title: e.title || e.type || "Plan event", note: e.note || null };
}

function HistoryTab({ auditLog }) {
  const entries = Array.isArray(auditLog) && auditLog.length
    ? [...auditLog].reverse()
    : [{ timestamp: null, type: "plan_generated", title: "Plan generated by Blot", note: "No audit entries yet." }];
  return (
    <ol>
      {entries.map((raw, i) => {
        const desc = describeEntry(raw);
        const entry = {
          at: relativeTime(raw.timestamp),
          tag: ACTOR_OF_TYPE[raw.type] || "blot",
          title: desc.title,
          note: desc.note,
        };
        return <HistoryRow key={`${raw.timestamp}-${i}`} entry={entry} isLast={i === entries.length - 1} />;
      })}
    </ol>
  );
}

function HistoryRow({ entry, isLast }) {
  const { currency } = useMoney();
  const isUser = entry.tag === "user";
  return (
    <li className="grid grid-cols-[10px_1fr] gap-3">
      <div className="flex flex-col items-center">
        <span className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${isUser ? "bg-apricot" : "bg-plum"}`} />
        {!isLast && <span className="flex-1 w-px bg-slate/15 my-1" />}
      </div>
      <div className={isLast ? "" : "pb-4"}>
        <p className="text-[11px] text-slate">
          {entry.at} · <span className={isUser ? "text-apricot/90" : "text-plum/85"}>{isUser ? "User" : "Blot"}</span>
        </p>
        <p className="text-[13px] text-ink mt-1 leading-snug">{entry.title}</p>
        {entry.note && (
          <p className="text-[12px] text-ink/60 leading-relaxed mt-0.5">{entry.note}</p>
        )}
        {entry.warning && (
          <p className="text-[12px] text-ink/65 leading-relaxed mt-0.5">
            <span className="text-apricot/90">⚠</span> {entry.warning}
            {entry.blotRecommended && (
              <span className="text-ink/45"> · Blot recommended {entry.blotRecommended}</span>
            )}
          </p>
        )}
      </div>
    </li>
  );
}

// ── Meta hierarchy tab — Ads Manager-style structure ───────────────

function buildMetaSpec(vm, currency = "USD") {
  const lines = [];
  lines.push(`CAMPAIGN: ${vm.campaign.name}`);
  lines.push(`Objective: ${objectiveLabel(vm.campaign.objective)}`);
  lines.push(`Buying type: ${buyingTypeLabel(vm.campaign.buyingType)}`);
  lines.push(`Bid strategy: ${labelBidStrategy(vm.campaign.bidStrategy)}`);
  if (vm.campaign.dailyBudgetCents != null) {
    lines.push(`Daily budget: ${formatMoney(vm.campaign.dailyBudgetCents, currency, { precision: "whole" })}`);
  }
  if (vm.campaign.lifetimeBudgetCents != null) {
    lines.push(`Lifetime budget: ${formatMoney(vm.campaign.lifetimeBudgetCents, currency, { precision: "whole" })}`);
  }
  if (vm.campaign.schedule?.start_date) {
    lines.push(
      `Schedule: ${vm.campaign.schedule.start_date}${
        vm.campaign.schedule.end_date ? ` → ${vm.campaign.schedule.end_date}` : " (ongoing)"
      }`
    );
  }
  lines.push(
    `Special Ad Category: ${vm.specialAdCategories.length === 0 ? "None" : vm.specialAdCategories.map(sacLabel).join(", ")}`
  );
  lines.push(`Expected delivery state: ${advantageStateLabel(vm.campaign.advantageState)}`);

  vm.adSets.forEach((adSet, i) => {
    lines.push("");
    lines.push(`AD SET ${i + 1} (${adSet.budget_split_pct}% budget): ${adSet.name}`);
    lines.push(`- Audience type: ${adSet.role === "prospecting" ? "Prospecting (new buyers)" : "Retention (past customers)"}`);
    lines.push(`- Optimization goal: ${optGoalLabel(adSet.optimization_goal)}`);
    lines.push(`- Conversion event: ${labelEvent(adSet.optimization_event)}`);
    lines.push(`- Billing event: ${billingLabel(adSet.billing_event)}`);
    lines.push(`- Advantage+ audience: ${adSet.targeting?.targeting_automation?.advantage_audience === 1 ? "On" : "Off"}`);
    lines.push(`- Geography: ${geoLabel(adSet.targeting?.geo_locations)}`);
    lines.push(`- Age range: ${adSet.targeting?.age_range?.min}-${adSet.targeting?.age_range?.max}`);
    lines.push(`- Ads: ${adSet.ads_per_ad_set}`);
    adSet.targeting?.custom_audiences?.forEach((a) => {
      lines.push(`+ Custom audience: ${a.name} (${audienceRoleLabel(a.role)})`);
    });
    adSet.targeting?.excluded_custom_audiences?.forEach((a) => {
      lines.push(`- Excluded: ${a.name} (${audienceRoleLabel(a.role)})`);
    });
  });

  return lines.join("\n");
}

function MetaTab({ vm }) {
  const { money, currency } = useMoney();
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-slate">Campaign structure</p>
        <CopyButton text={buildMetaSpec(vm, currency)} label="Copy spec" />
      </div>

      <Section heading="Campaign" name={vm.campaign.name}>
        <KV label="Objective" value={objectiveLabel(vm.campaign.objective)} />
        <KV label="Buying type" value={buyingTypeLabel(vm.campaign.buyingType)} />
        <KV label="Bid strategy" value={labelBidStrategy(vm.campaign.bidStrategy)} />
        {vm.campaign.dailyBudgetCents != null && (
          <KV label="Daily budget" value={money(vm.campaign.dailyBudgetCents, { precision: "whole" })} />
        )}
        {vm.campaign.lifetimeBudgetCents != null && (
          <KV label="Lifetime budget" value={money(vm.campaign.lifetimeBudgetCents, { precision: "whole" })} />
        )}
        <KV
          label="Special Ad Category"
          value={vm.specialAdCategories.length === 0 ? "None" : vm.specialAdCategories.map(sacLabel).join(", ")}
        />
        <KV label="Expected delivery state" value={advantageStateLabel(vm.campaign.advantageState)} />
        {vm.campaign.schedule?.start_date && (
          <KV
            label="Schedule"
            value={
              vm.campaign.schedule.end_date
                ? `${vm.campaign.schedule.start_date} → ${vm.campaign.schedule.end_date}`
                : `${vm.campaign.schedule.start_date} (ongoing)`
            }
          />
        )}
      </Section>

      {vm.adSets.map((adSet, i) => (
        <Section
          key={i}
          heading={`Ad set ${i + 1} · ${adSet.budget_split_pct}% budget`}
          name={adSet.name}
        >
          <KV label="Audience type" value={adSet.role === "prospecting" ? "Prospecting (new buyers)" : "Retention (past customers)"} />
          <KV label="Optimization goal" value={optGoalLabel(adSet.optimization_goal)} />
          <KV label="Conversion event" value={labelEvent(adSet.optimization_event)} />
          <KV label="Billing event" value={billingLabel(adSet.billing_event)} />
          <KV label="Advantage+ audience" value={adSet.targeting?.targeting_automation?.advantage_audience === 1 ? "On" : "Off"} />
          <KV label="Geography" value={geoLabel(adSet.targeting?.geo_locations)} />
          <KV label="Age range" value={`${adSet.targeting?.age_range?.min ?? "—"}–${adSet.targeting?.age_range?.max ?? "—"}`} />
          <KV label="Ads to create" value={adSet.ads_per_ad_set} />
          {adSet.targeting?.custom_audiences?.length > 0 && (
            <KVList label="Custom audiences" prefix="+">
              {adSet.targeting.custom_audiences.map((a, j) => (
                <li key={j}>
                  {a.name} <span className="text-slate">({audienceRoleLabel(a.role)})</span>
                </li>
              ))}
            </KVList>
          )}
          {adSet.targeting?.excluded_custom_audiences?.length > 0 && (
            <KVList label="Exclusions" prefix="−">
              {adSet.targeting.excluded_custom_audiences.map((a, j) => (
                <li key={j}>
                  {a.name} <span className="text-slate">({audienceRoleLabel(a.role)})</span>
                </li>
              ))}
            </KVList>
          )}
        </Section>
      ))}
    </div>
  );
}

function Section({ heading, name, children }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-slate">{heading}</p>
      {name && <p className="text-[14px] font-medium text-ink mt-0.5 mb-2">{name}</p>}
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function KV({ label, value }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 text-[12px]">
      <span className="text-slate">{label}</span>
      <span className="text-ink">{value}</span>
    </div>
  );
}

function KVList({ label, prefix, children }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 text-[12px]">
      <span className="text-slate">{label}</span>
      <ul className="text-ink space-y-0.5">
        {Array.from(children).map((child, i) => (
          <li key={i} className="flex items-baseline gap-1.5">
            <span className="text-slate">{prefix}</span>
            <span>{child.props?.children || child}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function objectiveLabel(o) {
  if (o === "OUTCOME_SALES") return "Sales";
  if (o === "OUTCOME_LEADS") return "Leads";
  if (o === "OUTCOME_APP_PROMOTION") return "App promotion";
  if (o === "OUTCOME_TRAFFIC") return "Traffic";
  if (o === "OUTCOME_AWARENESS") return "Awareness";
  if (o === "OUTCOME_ENGAGEMENT") return "Engagement";
  return o;
}

function buyingTypeLabel(b) {
  if (b === "AUCTION") return "Auction";
  if (b === "RESERVED") return "Reach & frequency";
  return b;
}

function optGoalLabel(g) {
  if (g === "OFFSITE_CONVERSIONS") return "Conversions";
  if (g === "LEAD_GENERATION") return "Lead generation";
  if (g === "QUALITY_LEAD") return "Quality leads";
  if (g === "APP_INSTALLS") return "App installs";
  if (g === "VALUE") return "Value";
  return g;
}

function billingLabel(b) {
  if (b === "IMPRESSIONS") return "Impressions";
  if (b === "LINK_CLICKS") return "Link clicks";
  return b;
}

function advantageStateLabel(s) {
  if (s === "ADVANTAGE_PLUS_SALES") return "Advantage+ Sales";
  if (s === "ADVANTAGE_PLUS_LEADS") return "Advantage+ Leads";
  if (s === "ADVANTAGE_PLUS_APP") return "Advantage+ App";
  return s;
}

function audienceRoleLabel(r) {
  if (r === "lookalike_1pct") return "1% lookalike";
  if (r === "past_customers") return "past customers";
  if (r === "value_based_seed") return "value-based seed";
  if (r === "cold") return "Cold prospecting";
  if (r === "lookalike") return "Lookalike";
  if (r === "retention") return "Retention";
  if (r === "retargeting") return "Retargeting";
  if (r === "prospecting") return "Prospecting";
  return r || "—";
}

function sacLabel(s) {
  if (s === "HOUSING") return "Housing";
  if (s === "EMPLOYMENT") return "Employment";
  if (s === "CREDIT") return "Credit";
  if (s === "ISSUES_ELECTIONS_POLITICS") return "Social issues, elections, politics";
  return s;
}

function geoLabel(geo) {
  if (!geo) return "—";
  const parts = [];
  if (geo.countries?.length) parts.push(geo.countries.map(countryLabel).join(", "));
  if (geo.regions?.length) parts.push(geo.regions.map((r) => r.name).join(", "));
  if (geo.custom_locations?.length) {
    parts.push(geo.custom_locations.map((c) => `${c.name} (${c.radius} ${c.distance_unit} radius)`).join(", "));
  }
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function countryLabel(code) {
  const map = { US: "United States", CA: "Canada", GB: "United Kingdom", AU: "Australia" };
  return map[code] || code;
}

// ── Reasoning tab (v5 / strategist) ──────────────────────────────────
//
// Strategist plans don't carry the v4 decision-entries array. They carry:
//   - target / break-even / expected CPA at the plan root
//   - decisionNotes : strategist heads-up cards { key, severity, title, detail }
//   - restraintReasons : { not_doing, reason } pairs
//
// We surface the same "what did Blot decide and why" content the v4 reasoning
// tab provided, sourced from these fields.

function buildReasoningSummaryV5(v5, currency = "USD") {
  const lines = [];
  const cpaLine = formatCpaMathLine(v5, currency);
  if (cpaLine) lines.push(cpaLine);
  (v5.decisionNotes || []).forEach((note) => {
    lines.push(`${note.title}\n  ${note.detail}`);
  });
  (v5.restraintReasons || []).forEach((r) => {
    lines.push(`Not doing: ${r.not_doing}\n  ${r.reason}`);
  });
  return lines.join("\n\n");
}

function formatCpaMathLine(v5, currency = "USD") {
  const parts = [];
  if (v5.targetCpaCents != null) parts.push(`target ${fmtDollarsFromCents(v5.targetCpaCents, currency)}`);
  if (v5.breakEvenCpaCents != null) parts.push(`break-even ${fmtDollarsFromCents(v5.breakEvenCpaCents, currency)}`);
  if (v5.expectedCpaCents != null) {
    const conf = v5.expectedCpaConfidence ? ` · ${v5.expectedCpaConfidence} confidence` : "";
    parts.push(`expected ${fmtDollarsFromCents(v5.expectedCpaCents, currency)}${conf}`);
  }
  if (!parts.length) return null;
  return `Cost-per-customer math\n  ${parts.join(" · ")}`;
}

function severityClass(sev) {
  if (sev === "critical") return "border-l-2 border-l-apricot/70 pl-3";
  if (sev === "warn") return "border-l-2 border-l-plum/40 pl-3";
  return "border-l-2 border-l-slate/20 pl-3";
}

function severityLabel(sev) {
  if (sev === "critical") return "Heads-up";
  if (sev === "warn") return "Note";
  return "Context";
}

function ReasoningTabV5({ v5 }) {
  const { currency } = useMoney();
  const hasAny = v5.targetCpaCents != null
    || v5.breakEvenCpaCents != null
    || v5.expectedCpaCents != null
    || (v5.decisionNotes?.length ?? 0) > 0
    || (v5.restraintReasons?.length ?? 0) > 0;
  if (!hasAny) return <p className="text-[12px] text-slate">No reasoning recorded for this plan.</p>;

  const sourceLabel = expectedCpaSourceLabel(v5.expectedCpaSource);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-slate">Strategy &amp; trade-offs</p>
        <CopyButton text={buildReasoningSummaryV5(v5, currency)} label="Copy summary" />
      </div>

      {(v5.targetCpaCents != null || v5.breakEvenCpaCents != null || v5.expectedCpaCents != null) && (
        <div className="rounded-lg border border-slate/15 bg-paper px-4 py-3 space-y-1.5">
          <p className="text-[11px] uppercase tracking-wide text-slate">Cost-per-customer math</p>
          {v5.targetCpaCents != null && (
            <KV label="Target" value={fmtDollarsFromCents(v5.targetCpaCents, currency)} />
          )}
          {v5.breakEvenCpaCents != null && (
            <KV label="Break-even" value={fmtDollarsFromCents(v5.breakEvenCpaCents, currency)} />
          )}
          {v5.expectedCpaCents != null && (
            <KV
              label="Expected"
              value={
                v5.expectedCpaConfidence
                  ? `${fmtDollarsFromCents(v5.expectedCpaCents, currency)} · ${v5.expectedCpaConfidence} confidence`
                  : fmtDollarsFromCents(v5.expectedCpaCents, currency)
              }
            />
          )}
          {sourceLabel && <KV label="Source" value={sourceLabel} />}
        </div>
      )}

      {(() => {
        // Pixel lives on the Review page (pre-launch gates), not the plan brief.
        // Filter its heads-up out here so the plan page doesn't double-surface it.
        const notes = (v5.decisionNotes || []).filter((n) => n.key !== "pixel_required_missing");
        if (!notes.length) return null;
        return (
          <div>
            <p className="text-[11px] uppercase tracking-wide text-slate mb-2">Decisions &amp; trade-offs</p>
            <div className="space-y-3">
              {notes.map((note, i) => (
                <div key={note.key || i} className={severityClass(note.severity)}>
                  <p className="text-[10px] uppercase tracking-wide text-slate">{severityLabel(note.severity)}</p>
                  <p className="text-[13px] font-medium text-ink leading-snug mt-0.5">{note.title}</p>
                  {note.detail && (
                    <p className="text-[12px] text-ink/65 leading-relaxed mt-1">{note.detail}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {(v5.restraintReasons?.length ?? 0) > 0 && (
        <div>
          <p className="text-[11px] uppercase tracking-wide text-slate mb-2">What we're not doing</p>
          <ul className="rounded-lg border border-slate/15 bg-paper divide-y divide-slate/10">
            {v5.restraintReasons.map((r, i) => (
              <li key={i} className="px-4 py-3">
                <p className="text-[13px] font-medium text-ink leading-snug">{r.not_doing}</p>
                {r.reason && (
                  <p className="text-[12px] text-ink/65 leading-relaxed mt-1">{r.reason}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Plain-English label for the cascade's projected_source enum
// (computeBudgetRecommendation). Kept in sync with legendNoteFor in
// ExpectedOutcomes.jsx — both describe the same source codes.
function expectedCpaSourceLabel(source) {
  if (!source) return null;
  switch (source) {
    case "user_stated": return "The numbers you shared";
    case "layer_0_product_learnings": return "Your past results for this product";
    case "calibrated_past_campaigns": return "Your past campaign results";
    case "relevance_matched_funnel": return "Your similar past ad sets";
    case "relevance_matched_partial": return "Your past ad sets, blended with industry data";
    case "layer_2_blot_network": return "Blot results from similar businesses";
    case "funnel_estimator_sourced": return "Your category benchmarks";
    case "funnel_estimator_grounded": return "Your category benchmarks (current web data)";
    case "benchmarks_funnel":
    case "benchmarks_published_cpa": return "Published industry benchmarks";
    default: return source.replace(/_/g, " ");
  }
}

// ── Meta hierarchy tab (v5 / strategist) ─────────────────────────────
//
// The new schema is multi-campaign-capable: pd.campaigns[] each with an
// ad_sets[] inside. Fields also moved: optimization_goal is gone, only
// optimization_event remains; targeting is a flat block with countries /
// regions / age_min / age_max instead of geo_locations + age_range.

function buildMetaSpecV5(v5, currency = "USD") {
  const lines = [];
  (v5.campaigns || []).forEach((c, ci) => {
    if (ci > 0) lines.push("");
    lines.push(`CAMPAIGN ${ci + 1}: ${campaignLabel(c)}`);
    lines.push(`Objective: ${objectiveLabel(c.objective)}`);
    if (c.delivery_type) lines.push(`Delivery: ${deliveryTypeLabel(c.delivery_type)}`);
    if (c.budget_level) lines.push(`Budget level: ${budgetLevelLabel(c.budget_level)}`);
    if (c.budget_cents != null) {
      const period = c.budget_period === "lifetime" ? "lifetime" : "daily";
      lines.push(`Budget: ${formatMoney(c.budget_cents, currency, { precision: "whole" })} ${period}`);
    }
    if (c.budget_pct != null) lines.push(`Share of plan: ${c.budget_pct}%`);
    if (c.catalog_id) lines.push(`Catalog: ${c.catalog_id}`);
    if (c.special_ad_categories?.length) {
      lines.push(`Special Ad Category: ${c.special_ad_categories.map(sacLabel).join(", ")}`);
    }

    (c.ad_sets || []).forEach((a, ai) => {
      lines.push("");
      const split = a.budget_split_pct != null ? ` (${a.budget_split_pct}% budget)` : "";
      lines.push(`AD SET ${ai + 1}${split}: ${a.name || "—"}`);
      lines.push(`- Role: ${audienceRoleLabel(a.role || a.audience_type)}`);
      if (a.optimization_event) lines.push(`- Conversion event: ${labelEvent(a.optimization_event)}`);
      if (a.billing_event) lines.push(`- Billing event: ${billingLabel(a.billing_event)}`);
      lines.push(`- Bid strategy: ${labelBidStrategy(a.bid_strategy)}`);
      if (a.budget_cents != null) lines.push(`- Budget: ${formatMoney(a.budget_cents, currency, { precision: "whole" })}`);
      if (a.targeting) {
        lines.push(`- Advantage+ audience: ${a.targeting.advantage_audience ? "On" : "Off"}`);
        lines.push(`- Geography: ${geoLabelV5(a.targeting)}`);
        lines.push(`- Age range: ${a.targeting.age_min ?? "—"}-${a.targeting.age_max ?? "—"}`);
      }
      if (a.refresh_cadence_days) lines.push(`- Refresh cadence: every ${a.refresh_cadence_days} days`);
      (a.targeting?.custom_audiences || []).forEach((aud) => {
        lines.push(`+ Custom audience: ${aud.id}`);
      });
      (a.targeting?.excluded_custom_audiences || []).forEach((aud) => {
        lines.push(`- Excluded: ${aud.id}`);
      });
      if (a.creative_brief) {
        lines.push(`- Ads: ${a.creative_brief.ad_count ?? "—"} · format ${a.creative_brief.format_preference ?? "—"} · CTA ${a.creative_brief.primary_cta ?? "—"}`);
        if (a.creative_brief.angle_themes?.length) {
          lines.push(`- Angles: ${a.creative_brief.angle_themes.join(", ")}`);
        }
      }
    });
  });
  return lines.join("\n");
}

function MetaTabV5({ v5 }) {
  const { money, currency } = useMoney();
  const campaigns = v5.campaigns || [];
  if (campaigns.length === 0) {
    return <p className="text-[12px] text-slate">No campaigns recorded in this plan.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-slate">Campaign structure</p>
        <CopyButton text={buildMetaSpecV5(v5, currency)} label="Copy spec" />
      </div>

      {campaigns.map((c, ci) => (
        <div key={ci} className="space-y-4">
          <Section heading={`Campaign ${campaigns.length > 1 ? ci + 1 : ""}`.trim()} name={campaignLabel(c)}>
            <KV label="Objective" value={objectiveLabel(c.objective)} />
            {c.delivery_type && <KV label="Delivery type" value={deliveryTypeLabel(c.delivery_type)} />}
            {c.budget_level && <KV label="Budget level" value={budgetLevelLabel(c.budget_level)} />}
            {c.budget_cents != null && (
              <KV
                label={c.budget_period === "lifetime" ? "Lifetime budget" : "Daily budget"}
                value={money(c.budget_cents, { precision: "whole" })}
              />
            )}
            {c.budget_pct != null && <KV label="Share of plan" value={`${c.budget_pct}%`} />}
            {c.catalog_id && <KV label="Catalog" value={c.catalog_id} />}
            {(c.special_ad_categories?.length > 0 || v5.specialAdCategories?.length > 0) && (
              <KV
                label="Special Ad Category"
                value={(c.special_ad_categories?.length
                  ? c.special_ad_categories
                  : v5.specialAdCategories
                ).map(sacLabel).join(", ") || "None"}
              />
            )}
          </Section>

          {(c.ad_sets || []).map((a, ai) => (
            <Section
              key={ai}
              heading={`Ad set ${ai + 1}${a.budget_split_pct != null ? ` · ${a.budget_split_pct}% budget` : ""}`}
              name={a.name || "—"}
            >
              <KV label="Audience role" value={audienceRoleLabel(a.role || a.audience_type)} />
              {a.optimization_event && (
                <KV label="Conversion event" value={labelEvent(a.optimization_event)} />
              )}
              {a.billing_event && <KV label="Billing event" value={billingLabel(a.billing_event)} />}
              <KV label="Bid strategy" value={labelBidStrategy(a.bid_strategy)} />
              {a.budget_cents != null && (
                <KV label="Budget" value={money(a.budget_cents, { precision: "whole" })} />
              )}
              {a.targeting && (
                <>
                  <KV
                    label="Advantage+ audience"
                    value={a.targeting.advantage_audience ? "On" : "Off"}
                  />
                  <KV label="Geography" value={geoLabelV5(a.targeting)} />
                  <KV
                    label="Age range"
                    value={`${a.targeting.age_min ?? "—"}–${a.targeting.age_max ?? "—"}`}
                  />
                </>
              )}
              {a.refresh_cadence_days != null && (
                <KV label="Creative refresh" value={`Every ${a.refresh_cadence_days} days`} />
              )}
              {a.creative_brief && (
                <>
                  {a.creative_brief.ad_count != null && (
                    <KV label="Ads to create" value={a.creative_brief.ad_count} />
                  )}
                  {a.creative_brief.format_preference && (
                    <KV label="Format" value={a.creative_brief.format_preference} />
                  )}
                  {a.creative_brief.primary_cta && (
                    <KV label="Primary CTA" value={a.creative_brief.primary_cta} />
                  )}
                  {a.creative_brief.angle_themes?.length > 0 && (
                    <KVList label="Angles" prefix="·">
                      {a.creative_brief.angle_themes.map((t, j) => <li key={j}>{t}</li>)}
                    </KVList>
                  )}
                </>
              )}
              {a.targeting?.custom_audiences?.length > 0 && (
                <KVList label="Custom audiences" prefix="+">
                  {a.targeting.custom_audiences.map((aud, j) => <li key={j}>{aud.id}</li>)}
                </KVList>
              )}
              {a.targeting?.excluded_custom_audiences?.length > 0 && (
                <KVList label="Exclusions" prefix="−">
                  {a.targeting.excluded_custom_audiences.map((aud, j) => <li key={j}>{aud.id}</li>)}
                </KVList>
              )}
            </Section>
          ))}
        </div>
      ))}
    </div>
  );
}

function campaignLabel(c) {
  if (c?.name) return c.name;
  const role = c?.campaign_role || c?.purpose;
  if (role) return `${role.charAt(0).toUpperCase()}${role.slice(1)} campaign`;
  return "Campaign";
}

function deliveryTypeLabel(d) {
  if (d === "ADVANTAGE_PLUS_SHOPPING") return "Advantage+ Shopping";
  if (d === "MANUAL_CBO_ADVANTAGE_AUDIENCE") return "Manual CBO · Advantage+ audience";
  if (d === "MANUAL_ABO_ADVANTAGE_AUDIENCE") return "Manual ABO · Advantage+ audience";
  if (d === "MANUAL_CBO_PLAIN") return "Manual CBO";
  if (d === "MANUAL_ABO_PLAIN") return "Manual ABO";
  return d;
}

function budgetLevelLabel(l) {
  if (l === "campaign") return "Campaign-level (CBO)";
  if (l === "adset") return "Ad-set-level (ABO)";
  return l;
}

function geoLabelV5(targeting) {
  if (!targeting) return "—";
  const parts = [];
  if (Array.isArray(targeting.countries) && targeting.countries.length) {
    parts.push(targeting.countries.map(countryLabel).join(", "));
  }
  if (Array.isArray(targeting.regions) && targeting.regions.length) {
    parts.push(targeting.regions.join(", "));
  }
  return parts.length ? parts.join(" · ") : "—";
}

function CopyButton({ text, label = "Copy" }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="text-[11px] text-plum hover:text-plum/70 px-2 py-0.5 rounded border border-plum/20 hover:border-plum/40 transition-colors"
    >
      {copied ? "Copied" : label}
    </button>
  );
}
