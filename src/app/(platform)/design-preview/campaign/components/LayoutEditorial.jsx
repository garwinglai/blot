"use client";

import VerdictBlock from "./VerdictBlock";
import SettingsStrip from "./SettingsStrip";
import NumbersDisplay from "./NumbersDisplay";
import ComparisonBar from "./ComparisonBar";
import ImportedNotice from "./ImportedNotice";
import HistoryLog from "./HistoryLog";
import LoadingState from "./LoadingState";
import { tierTone } from "./format";

export default function LayoutEditorial({ campaign, variants }) {
  const isLoading = !campaign.verdict && campaign.source === "imported";
  const tone = campaign.verdict ? tierTone(campaign.verdict.tier) : null;

  return (
    <article className="max-w-2xl mx-auto px-6 py-12 space-y-10">
      <header className="space-y-3">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.15em] text-slate/70">
          <span>{campaign.objective}</span>
          {tone && (
            <>
              <span className="text-slate/30">·</span>
              <span className={tone.text}>{tone.label}</span>
            </>
          )}
        </div>
        <h1 className="text-3xl font-semibold text-ink leading-tight tracking-tight">{campaign.name}</h1>
        <SettingsStrip campaign={campaign} variant="prose" />
      </header>

      {variants.imported === "banner" && <ImportedNotice campaign={campaign} variant="banner" />}

      {isLoading ? (
        <LoadingState variant={variants.loading} />
      ) : (
        <section className="space-y-5 border-l-2 border-plum/30 pl-6">
          <VerdictBlock campaign={campaign} variant={variants.verdict === "glance" ? "headline" : variants.verdict} />
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-xs font-medium uppercase tracking-wide text-slate/70">By the numbers</h2>
        <NumbersDisplay campaign={campaign} variant={variants.numbers === "grid" ? "hero" : variants.numbers} />
      </section>

      {variants.comparison !== "none" && (
        <section className="space-y-3 py-6 border-y border-slate/10">
          <ComparisonBar campaign={campaign} variant={variants.comparison === "inline" ? "fullwidth" : variants.comparison} />
        </section>
      )}

      {variants.imported === "card" && <ImportedNotice campaign={campaign} variant="card" />}

      <section>
        <HistoryLog campaign={campaign} variant={variants.history} />
      </section>
    </article>
  );
}
