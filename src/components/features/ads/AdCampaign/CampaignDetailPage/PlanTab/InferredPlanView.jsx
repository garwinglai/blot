"use client";

import { ArrowPathIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { useMoney } from "@/contexts/CurrencyContext";

/**
 * InferredPlanView — full-page rendering for a plan whose `source` is
 * meta_inferred. Shows the assessment, observed metrics, targets, alerts,
 * and recommendations in stacked sections matching the rest of the
 * campaign detail rhythm (rounded-xl cards, slate borders, ink typography).
 *
 * For blot_authored plans we use PlanBrief.
 */
export default function InferredPlanView({ plan, onReanalyze, isAnalyzing }) {
  const { money } = useMoney();
  const data = plan?.plan_data || {};
  const a = data.assessment || {};
  const observed = data.observed || {};
  const targets = data.targets || {};
  const alerts = data.alerts || [];
  const recommendations = data.recommendations || [];

  return (
    <div className="space-y-6">
      <Header data={data} onReanalyze={onReanalyze} isAnalyzing={isAnalyzing} />

      <Section title="Assessment">
        <div className="rounded-xl border border-slate/10 bg-paper px-5 py-4 space-y-3">
          <p className="text-[15px] text-ink font-medium">{a.headline}</p>
          {a.lifecycle_evidence && (
            <p className="text-[13px] text-slate leading-relaxed">{a.lifecycle_evidence}</p>
          )}
          {a.primary_concern && a.primary_concern !== "None — performance is meeting scale criteria." && (
            <KeyValueRow label="Concern" value={a.primary_concern} />
          )}
          {a.recommendation && <KeyValueRow label="Recommendation" value={a.recommendation} />}
          {a.reasoning && <KeyValueRow label="Why" value={a.reasoning} muted />}
        </div>
      </Section>

      <Section title="Observed">
        <KeyValueCard rows={buildObservedRows(observed, money)} />
      </Section>

      <Section title="Targets">
        <KeyValueCard rows={buildTargetRows(targets, money)} />
      </Section>

      {alerts.length > 0 && (
        <Section title="Alerts">
          <ul className="rounded-xl border border-slate/10 bg-paper px-5 py-3 divide-y divide-slate/8">
            {alerts.map((alert, i) => (
              <li key={i} className="py-2 text-[13px] text-ink">
                {typeof alert === "string" ? alert : alert.message}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {recommendations.length > 0 && (
        <Section title="Plan-level recommendations">
          <ol className="space-y-1">
            {recommendations.map((rec, i) => (
              <li key={rec.key || i} className="flex items-start gap-3 px-1 py-2">
                <span className="text-[12px] tabular-nums text-slate pt-0.5 w-5 shrink-0 text-right">
                  {i + 1}.
                </span>
                <div>
                  <p className="text-[13px] text-ink">{rec.title}</p>
                  {rec.detail && <p className="text-[12px] text-slate mt-0.5">{rec.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </div>
  );
}

function Header({ data, onReanalyze, isAnalyzing }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div className="flex items-center gap-2">
        <SparklesIcon className="w-4 h-4 text-plum/70 shrink-0" />
        <p className="text-[12px] text-slate">
          Inferred plan · built{" "}
          <span className="text-ink">
            {data.built_at ? new Date(data.built_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—"}
          </span>
        </p>
      </div>
      <button
        type="button"
        onClick={onReanalyze}
        disabled={isAnalyzing}
        className="inline-flex items-center gap-1.5 text-[12px] text-slate hover:text-ink transition-colors px-2 py-1 rounded hover:bg-slate/5 disabled:opacity-50"
      >
        <ArrowPathIcon className={`w-3.5 h-3.5 ${isAnalyzing ? "animate-spin" : ""}`} />
        {isAnalyzing ? "Re-analyzing…" : "Re-analyze"}
      </button>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-ink mb-2">{title}</h3>
      {children}
    </section>
  );
}

function KeyValueCard({ rows }) {
  if (!rows.length) return null;
  return (
    <div className="rounded-xl border border-slate/10 bg-paper px-5 py-4">
      <dl className="space-y-2.5">
        {rows.map(({ label, value }) => (
          <KeyValueRow key={label} label={label} value={value} />
        ))}
      </dl>
    </div>
  );
}

function KeyValueRow({ label, value, muted }) {
  return (
    <div className="grid grid-cols-[140px_1fr] items-baseline gap-3">
      <dt className="text-[12px] text-slate">{label}</dt>
      <dd className={`text-[13px] leading-snug ${muted ? "text-slate" : "text-ink"}`}>{value}</dd>
    </div>
  );
}

function buildObservedRows(o, money) {
  const rows = [];
  if (o.days_running != null) rows.push({ label: "Days running", value: o.days_running });
  if (o.days_dormant) rows.push({ label: "Days dormant", value: o.days_dormant });
  if (o.spend_cents != null) rows.push({ label: "Spend", value: money(o.spend_cents, { precision: "whole" }) });
  if (o.conversions != null) rows.push({ label: "Conversions", value: o.conversions });
  if (o.cpa_cents != null) rows.push({ label: "CPA", value: money(o.cpa_cents, { precision: "exact" }) });
  if (o.roas != null) rows.push({ label: "ROAS", value: `${o.roas.toFixed(2)}×` });
  if (o.ctr_pct != null) rows.push({ label: "CTR", value: `${(o.ctr_pct).toFixed(2)}%` });
  if (o.cpc_cents) rows.push({ label: "CPC", value: money(o.cpc_cents, { precision: "exact" }) });
  if (o.cpm_cents) rows.push({ label: "CPM", value: money(o.cpm_cents, { precision: "exact" }) });
  if (o.frequency != null) rows.push({ label: "Frequency", value: `${o.frequency.toFixed(1)}×` });
  if (o.daily_budget_cents) rows.push({ label: "Daily budget", value: money(o.daily_budget_cents, { precision: "whole" }) });
  return rows;
}

function buildTargetRows(t, money) {
  const rows = [];
  if (t.cpa_cents != null) rows.push({ label: "CPA target", value: money(t.cpa_cents, { precision: "whole" }) });
  if (t.roas != null) rows.push({ label: "ROAS target", value: `${t.roas.toFixed(2)}×` });
  if (t.frequency_max != null) rows.push({ label: "Frequency cap", value: `${t.frequency_max.toFixed(1)}×` });
  if (t.learning_phase_conversions != null) rows.push({ label: "Learning threshold", value: `${t.learning_phase_conversions} conversions` });
  if (t.daily_budget_floor_cents) rows.push({ label: "Daily budget floor", value: money(t.daily_budget_floor_cents, { precision: "whole" }) });
  return rows;
}
