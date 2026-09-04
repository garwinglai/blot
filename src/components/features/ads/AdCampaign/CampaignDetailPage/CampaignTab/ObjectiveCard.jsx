"use client";

import { useMetaCampaign } from "@/hooks";
import { useMoney } from "@/contexts/CurrencyContext";
import { formatDate, MetricStat } from "../shared";

const LEADS_EXPLAINER = "Meta is showing your ads to people most likely to submit a lead form.";
const SALES_EXPLAINER =
  "Meta is showing your ads to people most likely to take the conversion action you've set (e.g. purchase, sign-up).";
const APP_EXPLAINER = "Meta is showing your ads to people most likely to install or take action in your app.";

const OBJECTIVE_EXPLAINERS = {
  Sales: SALES_EXPLAINER,
  Leads: LEADS_EXPLAINER,
  "App promotion": APP_EXPLAINER,
  Traffic:
    "Meta is showing your ads to people most likely to click through to your site.",
  Awareness:
    "Meta is maximizing reach with your budget — showing your ads to as many people as possible in your audience.",
  Engagement:
    "Meta is showing your ads to people most likely to engage (like, comment, share, save).",
  // Legacy spellings still stored on older rows.
  "Lead Generation": LEADS_EXPLAINER,
  Conversions: SALES_EXPLAINER,
  "App Promotion": APP_EXPLAINER,
};

export default function ObjectiveCard({ campaign }) {
  const { money } = useMoney();
  const explainer =
    OBJECTIVE_EXPLAINERS[campaign.objective] ||
    "Meta is optimizing delivery based on your campaign settings.";

  // Today's spend isn't part of the lifetime insights the overview loads, so
  // pull a today-scoped copy of this campaign just for the daily-spend stat.
  const { campaign: todayCampaign } = useMetaCampaign(campaign.id, { datePreset: "today" });
  const todaySpend = todayCampaign?.insights?.spend;

  const dateLabel = campaign.startTime
    ? `${formatDate(campaign.startTime)} – ${campaign.endTime ? formatDate(campaign.endTime) : "ongoing"}`
    : "—";

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-2">Objective</h2>
      <div className="rounded-xl border border-slate/10 bg-paper px-5 py-4 space-y-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-ink">{campaign.objective}</p>
          <p className="text-sm text-slate leading-relaxed">{explainer}</p>
        </div>

        {/* The three money figures are the point of this card, so they take the
            card's size. Dates is metadata that happens to sit in a stat slot —
            at metric size a range would wrap to three lines. */}
        <div className="grid grid-cols-4 gap-4 pt-3 border-t border-slate/10">
          <MetricStat label="Daily Budget" value={campaign.dailyBudget ? money(campaign.dailyBudget, { precision: "exact" }) : "—"} />
          <MetricStat label="Daily Spent" value={todaySpend != null ? money(todaySpend, { precision: "exact" }) : "—"} />
          <MetricStat label="Total Spent" value={campaign.insights?.spend ? money(campaign.insights.spend, { precision: "exact" }) : "—"} />
          <MetricStat label="Dates" value={dateLabel} size="sm" wrap />
        </div>
      </div>
    </section>
  );
}

