"use client";

import VerdictBlock from "./VerdictBlock";
import SettingsStrip from "./SettingsStrip";
import NumbersDisplay from "./NumbersDisplay";
import ComparisonBar from "./ComparisonBar";
import ImportedNotice from "./ImportedNotice";
import HistoryLog from "./HistoryLog";
import LoadingState from "./LoadingState";

export default function LayoutCards({ campaign, variants }) {
  const isLoading = !campaign.verdict && campaign.source === "imported";
  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-4">
      <header>
        <h1 className="text-2xl font-semibold text-ink">{campaign.name}</h1>
      </header>

      {variants.imported === "banner" && <ImportedNotice campaign={campaign} variant="banner" />}

      <Card title="Verdict">
        {isLoading ? (
          <LoadingState variant={variants.loading} />
        ) : (
          <VerdictBlock campaign={campaign} variant={variants.verdict} />
        )}
      </Card>

      <Card title="Settings">
        <SettingsStrip campaign={campaign} variant="card" />
      </Card>

      <Card title="Performance">
        <NumbersDisplay campaign={campaign} variant={variants.numbers === "row" ? "grid" : variants.numbers} />
      </Card>

      {variants.comparison !== "none" && (
        <Card title="Vs benchmark">
          <ComparisonBar campaign={campaign} variant={variants.comparison === "inline" ? "fullwidth" : variants.comparison} />
        </Card>
      )}

      {variants.imported === "card" && <ImportedNotice campaign={campaign} variant="card" />}

      <Card title="Activity">
        <HistoryLog campaign={campaign} variant={variants.history} />
      </Card>
    </div>
  );
}

function Card({ title, children }) {
  return (
    <section className="rounded-xl border border-slate/10 bg-paper px-5 py-4 space-y-3">
      <h3 className="text-[11px] uppercase tracking-wide text-slate/70 font-medium">{title}</h3>
      <div>{children}</div>
    </section>
  );
}
