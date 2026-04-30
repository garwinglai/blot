"use client";

import VerdictBlock from "./VerdictBlock";
import SettingsStrip from "./SettingsStrip";
import NumbersDisplay from "./NumbersDisplay";
import ComparisonBar from "./ComparisonBar";
import ImportedNotice from "./ImportedNotice";
import HistoryLog from "./HistoryLog";
import LoadingState from "./LoadingState";

export default function LayoutCockpit({ campaign, variants }) {
  const isLoading = !campaign.verdict && campaign.source === "imported";
  return (
    <div className="max-w-4xl mx-auto px-6 py-8 space-y-8">
      <header className="flex items-start justify-between gap-6">
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-2xl font-semibold text-ink truncate">{campaign.name}</h1>
          <SettingsStrip campaign={campaign} variant="pills" />
        </div>
      </header>

      {variants.imported === "banner" && <ImportedNotice campaign={campaign} variant="banner" />}

      <NumbersDisplay campaign={campaign} variant={variants.numbers === "row" ? "grid" : variants.numbers} />

      {isLoading ? (
        <LoadingState variant={variants.loading} />
      ) : (
        <section className="rounded-xl border border-slate/10 bg-paper px-5 py-5 space-y-4">
          <VerdictBlock campaign={campaign} variant={variants.verdict === "paragraph" ? "glance" : variants.verdict} />
          <ComparisonBar campaign={campaign} variant={variants.comparison} />
        </section>
      )}

      {variants.imported === "card" && <ImportedNotice campaign={campaign} variant="card" />}

      <HistoryLog campaign={campaign} variant={variants.history} />
    </div>
  );
}
