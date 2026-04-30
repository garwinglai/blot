"use client";

import VerdictBlock from "./VerdictBlock";
import SettingsStrip from "./SettingsStrip";
import NumbersDisplay from "./NumbersDisplay";
import ComparisonBar from "./ComparisonBar";
import ImportedNotice from "./ImportedNotice";
import HistoryLog from "./HistoryLog";
import LoadingState from "./LoadingState";

export default function LayoutNarrative({ campaign, variants }) {
  const isLoading = !campaign.verdict && campaign.source === "imported";
  return (
    <div className="max-w-2xl mx-auto px-6 py-10 space-y-10">
      <CampaignHeader campaign={campaign} />
      {variants.imported === "banner" && <ImportedNotice campaign={campaign} variant="banner" />}
      {isLoading ? (
        <LoadingState variant={variants.loading} />
      ) : (
        <section className="space-y-6">
          <VerdictBlock campaign={campaign} variant={variants.verdict} />
          <ComparisonBar campaign={campaign} variant={variants.comparison} />
        </section>
      )}
      {variants.imported === "card" && <ImportedNotice campaign={campaign} variant="card" />}
      <NumbersDisplay campaign={campaign} variant={variants.numbers} />
      <HistoryLog campaign={campaign} variant={variants.history} />
    </div>
  );
}

function CampaignHeader({ campaign }) {
  return (
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold text-ink">{campaign.name}</h1>
      <SettingsStrip campaign={campaign} variant="prose" />
    </header>
  );
}
