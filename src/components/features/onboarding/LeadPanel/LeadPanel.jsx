"use client";

import { useEffect, useState } from "react";
import { useLeadBrandKit } from "@/hooks/onboarding/useLeadBrandKit";
import { progressFromLead } from "@/lib/onboarding/progressFromLead";
import AnalysisChecklist from "./AnalysisChecklist";
import LeadBrandKit from "./LeadBrandKit";
import LeadAuditReport from "./LeadAuditReport";
import LeadCompetitors from "./LeadCompetitors";

/**
 * The left half: what Blot found, in two tabs.
 *
 * ⚠️ THE CHECKLIST IS NOT A LOADING STATE, IT IS THE FIRST THING THIS PANEL
 * SHOWS. A spinner for ninety seconds says "wait" and nothing else; a list of
 * sentences ticking off says what is being done and roughly how much is left, on
 * the one screen where a stranger is deciding whether this thing is real. It
 * stays visible above the tabs even after both halves land, because it is the
 * receipt for the minute they just spent.
 *
 * ⚠️ THE TABS APPEAR AS THEIR CONTENT DOES, NOT BOTH AT THE END. The brand read
 * and the page read finish at different times and neither waits for the other,
 * so holding the first one back until the second arrives would waste the gap on
 * an empty panel.
 *
 * ⚠️ THE PANEL CHROME PAINTS ON FRAME ONE. Title, tabs and checklist rows are
 * all present immediately, greyed where there is no data yet. Only data
 * skeletons, never a blank panel — see project_panel_loading_states.
 */

const TABS = [
  { id: "brand", label: "Brand kit" },
  { id: "page", label: "Page analysis" },
  { id: "competitors", label: "Competitors" },
];

export default function LeadPanel({ lead, patchLead, progress, streaming, onUnlock }) {
  const brandKit = useLeadBrandKit({ lead, patchLead });

  /**
   * ⚠️ THE STREAM WHILE IT RUNS, THE ROW AFTER IT. Live progress is the only
   * thing that knows what is happening right now; the row is the only thing that
   * survives a reload. Reading the stream alone meant a refresh showed five
   * empty rows on a finished analysis — see progressFromLead.
   */
  const shown = progress?.length ? progress : progressFromLead(lead);
  const [tab, setTab] = useState("brand");

  const hasBrand = Boolean(lead?.brand);
  const hasAudit = Boolean(lead?.audit);
  // ⚠️ GATED ON THERE BEING BRANDS, NOT ON THE COLUMN EXISTING. A search that
  // came back empty writes nothing, and a lead from before this feature has no
  // column at all — both are the same thing to this panel: a tab with nothing
  // in it, which is worse than no tab.
  const hasCompetitors = Boolean(lead?.competitors?.brands?.length);
  const ready = hasBrand || hasAudit || hasCompetitors;

  // Land on whichever half arrived. The brand read usually wins the race, but
  // opening on an empty Brand tab because it happened to lose would read as the
  // panel being broken rather than as one half still running.
  useEffect(() => {
    if (!hasBrand && hasAudit) setTab("page");
  }, [hasBrand, hasAudit]);

  return (
    <div className="@container flex h-full min-h-0 flex-col px-6 py-8">
      <header className="shrink-0">
        <h2 className="text-lg font-semibold text-ink">What Blot found</h2>
        {/* ⚠️ THE DURATION IS SAID OUT LOUD BECAUSE IT IS LONG. Both halves plus
            the competitor search run for roughly a minute, and a checklist with
            no stated length reads as open-ended — the visitor cannot tell a slow
            job from a stuck one. Naming it up front turns the wait into
            something they agreed to rather than something happening to them.

            ⚠️ "a minute or two" IS DELIBERATELY GENEROUS. Measured around 45 to
            70 seconds, and it varies with how fast someone else's site renders.
            Quoting the floor would make the common case feel late. */}
        <p className="mt-1 text-sm text-slate">
          {streaming
            ? "Working through your site now. This might take a minute or two."
            : "Here is what came back."}
        </p>
      </header>

      {/* Collapses to a compact receipt once there is something to read, so the
          finished report gets the room rather than the progress list. */}
      <div className={`shrink-0 ${ready ? "mt-4" : "mt-6"}`}>
        <AnalysisChecklist progress={shown} streaming={streaming} compact={ready} />
      </div>

      {ready && (
        <>
          <div className="mt-5 flex shrink-0 items-center gap-5 border-b border-silver/20">
            {TABS.map(({ id, label }) => {
              const empty = id === "brand" ? !hasBrand : id === "page" ? !hasAudit : !hasCompetitors;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  disabled={empty}
                  className={`-mb-px border-b-2 pb-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    tab === id
                      ? "border-ink font-semibold text-ink"
                      : "border-transparent font-medium text-slate hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 pt-5">
            {tab === "brand" && hasBrand && (
              <LeadBrandKit
                brandKit={brandKit}
                logoUrl={lead.brand?.logo_url}
                colors={lead.brand?.analysis?.colors}
                feedstock={lead.brand?.feedstock}
                onUnlock={onUnlock}
              />
            )}
            {tab === "page" && <LeadAuditReport audit={lead.audit} onUnlock={onUnlock} />}
            {tab === "competitors" && hasCompetitors && (
              <LeadCompetitors
                competitors={lead.competitors}
                businessName={lead.brand?.analysis?.business_name || lead.identity?.name}
                onUnlock={onUnlock}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
