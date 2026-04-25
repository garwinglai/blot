"use client";

import { useState } from "react";

export default function AdvancedDetails({ vm }) {
  const [tab, setTab] = useState("reasoning");
  if (!vm) return null;

  return (
    <details className="group rounded-xl border border-slate/15 [&_summary::-webkit-details-marker]:hidden">
      <summary className="cursor-pointer flex items-center justify-between px-4 py-3 list-none">
        <span className="text-[13px] font-medium text-ink">Advanced details</span>
        <span className="text-slate text-[11px] group-open:rotate-180 transition-transform">▾</span>
      </summary>

      <div className="border-t border-slate/15">
        <div className="flex border-b border-slate/15 text-[12px]">
          <TabButton active={tab === "reasoning"} onClick={() => setTab("reasoning")}>Reasoning</TabButton>
          <TabButton active={tab === "history"} onClick={() => setTab("history")}>Change history</TabButton>
          <TabButton active={tab === "meta"} onClick={() => setTab("meta")}>Meta hierarchy</TabButton>
        </div>
        <div className="p-4">
          {tab === "reasoning" && <ReasoningTab vm={vm} />}
          {tab === "history" && <HistoryTab />}
          {tab === "meta" && <MetaTab vm={vm} />}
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

// Translates the Blot audit entry into a one-line decision title in the
// vocabulary an experienced Meta media buyer uses (Ads Manager + practitioner
// forums). The exact JSON / API tree lives in the Meta hierarchy tab.
function decisionTitle(entry) {
  const out = entry.output;
  switch (entry.key) {
    case "objective": {
      if (out === "OUTCOME_SALES") return "Sales objective";
      if (out === "OUTCOME_LEADS") return "Leads objective";
      if (out === "OUTCOME_APP_PROMOTION") return "App promotion objective";
      return `${out} objective`;
    }
    case "ad_set_count": {
      const count = out?.count ?? out;
      if (count === 2) return "2 ad sets — prospecting + retention";
      return "1 ad set — prospecting only";
    }
    case "optimization_event":
      return `${labelEvent(out)} as conversion event`;
    case "constraint_regime":
      return out === "STANDARD"
        ? "Standard delivery (no Special Ad Category)"
        : "Special Ad Category restrictions";
    case "ads_per_ad_set.prospecting":
      return `${out} ads in prospecting ad set`;
    case "ads_per_ad_set.retention":
      return `${out} ads in retention ad set`;
    case "bid_strategy":
      return `Bid strategy: ${labelBidStrategy(out)}`;
    default:
      return entry.key;
  }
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

// Generates the strategist "why" line. Pulls real numbers from the view
// model when available, falls back to the reason_code slug if not. Reads
// like a one-sentence strategist note next to each decision.
function decisionWhy(entry, vm) {
  const cohort = vm.cohort || {};
  const econ = vm.economics || {};

  switch (entry.key) {
    case "objective":
      if (entry.reason_code === "sales_with_pixel") return "Pixel connected, sales-intent intake.";
      return readableReason(entry.reason_code);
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
      return readableReason(entry.reason_code);
    }
    case "ads_per_ad_set.prospecting":
      return "Daily budget supports this many ads while keeping each above Meta's per-ad spend floor.";
    case "ads_per_ad_set.retention":
      return "Smaller audience. Fewer ads avoids burning the cohort with high frequency.";
    case "constraint_regime":
      if (entry.output === "STANDARD") {
        return "Industry doesn't trigger Meta's housing, employment, credit, or social-issues categories.";
      }
      return "Industry triggers SAC. Lookalikes off, age locked 18-65, Advantage+ audience forced on.";
    default:
      return readableReason(entry.reason_code);
  }
}

function readableReason(code) {
  if (!code) return "";
  return code.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) + ".";
}

function buildReasoningSummary(entries, vm) {
  return entries
    .map((e) => `${decisionTitle(e)}\n  ${decisionWhy(e, vm)}`)
    .join("\n\n");
}

function ReasoningTab({ vm }) {
  const entries = vm.audit;
  if (!entries?.length) return <p className="text-[12px] text-slate">No audit entries.</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-slate">{entries.length} decisions</p>
        <CopyButton text={buildReasoningSummary(entries, vm)} label="Copy summary" />
      </div>
      <div className="rounded-lg border border-slate/15 bg-paper divide-y divide-slate/10">
        {entries.map((e, i) => (
          <div key={i} className="px-4 py-3">
            <p className="text-[13px] font-medium text-ink leading-snug">{decisionTitle(e)}</p>
            <p className="text-[12px] text-ink/65 leading-relaxed mt-1">{decisionWhy(e, vm)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Change history tab — chronological trail ───────────────────────────

// Stub history; the real implementation reads from plan_data.user_overrides[]
// + plan_data.audit.entries timestamps. Each entry's tag reflects whether
// the FINAL value matched Blot's recommendation (regardless of who initiated
// the change). User-tag entries that triggered a warning surface it inline.
const SAMPLE_HISTORY = [
  {
    at: "Mar 12 · 10:42",
    tag: "blot",
    title: "Daily budget set to $500",
    note: "Projects 200 sales per week. Clears Meta's 50-event learning floor.",
  },
  {
    at: "Mar 12 · 10:43",
    tag: "blot",
    title: "Added retention ad set",
    note: "1,450-customer cohort, 34% repeat rate. Retention economically justified.",
  },
  {
    at: "Mar 12 · 10:48",
    tag: "blot",
    title: "Conversion event: Purchase",
    note: "Weekly volume above Meta's 50-event learning threshold.",
  },
  {
    at: "Mar 12 · 11:14",
    tag: "user",
    title: "Daily budget changed: $500 → $300",
    warning: "Drops below 50-event learning floor. Projected 120 sales per week.",
    blotRecommended: "$500, or $400 minimum to preserve learning.",
  },
  {
    at: "Mar 12 · 11:18",
    tag: "blot",
    title: "Conversion event downshifted: Purchase → Add-to-cart",
    note: "Cascade fired. Weekly purchase volume below threshold after override.",
  },
];

function HistoryTab() {
  return (
    <ol>
      {SAMPLE_HISTORY.map((e, i) => (
        <HistoryRow key={i} entry={e} isLast={i === SAMPLE_HISTORY.length - 1} />
      ))}
    </ol>
  );
}

// Quiet timeline row. Dot tone differentiates Blot vs. user actions; the
// metadata line carries the timestamp plus a soft inline author label. Title
// is regular weight, the note (and any warning) inherit the muted tone so
// nothing competes with the title.
function HistoryRow({ entry, isLast }) {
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

// Builds a plain-text spec that a media buyer can paste into Slack, email,
// or a doc. Mirrors the on-screen layout, no schema field paths, no JSON.
function buildMetaSpec(vm) {
  const lines = [];
  lines.push(`CAMPAIGN: ${vm.campaign.name}`);
  lines.push(`Objective: ${objectiveLabel(vm.campaign.objective)}`);
  lines.push(`Buying type: ${buyingTypeLabel(vm.campaign.buyingType)}`);
  lines.push(`Bid strategy: ${labelBidStrategy(vm.campaign.bidStrategy)}`);
  if (vm.campaign.dailyBudgetCents != null) {
    lines.push(`Daily budget: $${(vm.campaign.dailyBudgetCents / 100).toLocaleString()}`);
  }
  if (vm.campaign.lifetimeBudgetCents != null) {
    lines.push(`Lifetime budget: $${(vm.campaign.lifetimeBudgetCents / 100).toLocaleString()}`);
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
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-slate">Campaign structure</p>
        <CopyButton text={buildMetaSpec(vm)} label="Copy spec" />
      </div>

      <Section heading="Campaign" name={vm.campaign.name}>
        <KV label="Objective" value={objectiveLabel(vm.campaign.objective)} />
        <KV label="Buying type" value={buyingTypeLabel(vm.campaign.buyingType)} />
        <KV label="Bid strategy" value={labelBidStrategy(vm.campaign.bidStrategy)} />
        {vm.campaign.dailyBudgetCents != null && (
          <KV label="Daily budget" value={`$${(vm.campaign.dailyBudgetCents / 100).toLocaleString()}`} />
        )}
        {vm.campaign.lifetimeBudgetCents != null && (
          <KV label="Lifetime budget" value={`$${(vm.campaign.lifetimeBudgetCents / 100).toLocaleString()}`} />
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
          <KV
            label="Advantage+ audience"
            value={adSet.targeting?.targeting_automation?.advantage_audience === 1 ? "On" : "Off"}
          />
          <KV
            label="Geography"
            value={geoLabel(adSet.targeting?.geo_locations)}
          />
          <KV
            label="Age range"
            value={`${adSet.targeting?.age_range?.min ?? "—"}–${adSet.targeting?.age_range?.max ?? "—"}`}
          />
          <KV label="Ads to create" value={adSet.ads_per_ad_set} />
          {adSet.targeting?.custom_audiences?.length > 0 && (
            <KVList label="Custom audiences" prefix="+">
              {adSet.targeting.custom_audiences.map((a, j) => (
                <li key={j}>
                  {a.name} <span className="text-slate/70">({audienceRoleLabel(a.role)})</span>
                </li>
              ))}
            </KVList>
          )}
          {adSet.targeting?.excluded_custom_audiences?.length > 0 && (
            <KVList label="Exclusions" prefix="−">
              {adSet.targeting.excluded_custom_audiences.map((a, j) => (
                <li key={j}>
                  {a.name} <span className="text-slate/70">({audienceRoleLabel(a.role)})</span>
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
            <span className="text-slate/60">{prefix}</span>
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
  return r;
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
  if (geo.countries?.length) {
    parts.push(geo.countries.map(countryLabel).join(", "));
  }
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
