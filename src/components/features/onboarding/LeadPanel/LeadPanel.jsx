"use client";

import { useEffect, useState } from "react";
import { useLeadBrandKit } from "@/hooks/onboarding/useLeadBrandKit";
import { progressFromLead } from "@/lib/onboarding/progressFromLead";
import AnalysisChecklist from "./AnalysisChecklist";
import BlottieTrail from "./BlottieTrail";
import LeadBrandKit from "./LeadBrandKit";
import LeadAuditReport from "./LeadAuditReport";
import LeadCompetitors from "./LeadCompetitors";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";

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
 * ⚠️ THE REPORT APPEARS WHEN THE WHOLE ANALYSIS IS DONE, NOT AS EACH HALF LANDS.
 * This used to open the tabs on the first half to arrive, on the reasoning that
 * an empty panel wastes the gap. It reads worse than it sounds: the brand kit
 * slid in under a checklist still spinning on "Finding who else advertises
 * here", so the finished-looking report was missing a tab and the visitor had no
 * way to know whether it was still coming. A report that arrives whole, once,
 * after a wait the checklist has been narrating the entire time, is the better
 * trade — the gap is not empty, it is the checklist doing its job.
 *
 * ⚠️ THE PANEL CHROME PAINTS ON FRAME ONE. Title, wait line and every checklist
 * row are present immediately, greyed where there is no data yet. Only data
 * skeletons, never a blank panel — see project_panel_loading_states. The tabs
 * are the exception and they are chrome for content that does not exist yet:
 * they arrive with the report, all at once, per the note above.
 */

/**
 * ⚠️ COMPETITORS IS BEHIND A KILL SWITCH — see competitorResearchEnabled.js. The
 * tab is filtered out rather than deleted, and `hasCompetitors` below is forced
 * false with it, so a lead row written while the feature was on does not open a
 * tab that no longer renders.
 */
const TABS = [
  { id: "brand", label: "Brand kit" },
  { id: "page", label: "Page analysis" },
  ...(COMPETITOR_RESEARCH_ENABLED ? [{ id: "competitors", label: "Competitors" }] : []),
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
  /**
   * ⚠️ GATED ON THE SEARCH HAVING RUN, NOT ON IT HAVING FOUND ANYONE. This was
   * `brands?.length` and it hid the tab on exactly the run that needed
   * explaining: seven terms searched, fifty-seven advertisers seen, none good
   * enough to show. A greyed-out tab says "broken"; the tab says what was tried
   * and offers a deeper search after signup. A lead from before this feature has
   * no column at all, and that one correctly gets no tab.
   */
  const hasCompetitors = COMPETITOR_RESEARCH_ENABLED && Boolean(lead?.competitors);
  /**
   * ⚠️ `!streaming` IS THE GATE, so nothing opens until every step has landed.
   * See the note at the top of this file: half a report under a live checklist
   * looks like a report with a piece missing.
   */
  const ready = !streaming && (hasBrand || hasAudit || hasCompetitors);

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
        {/* ⚠️ THE DURATION MOVED TO AnalysisWait AND MUST NOT COME BACK HERE.
            It was right to state a length — a checklist with no stated length
            reads as open-ended, and the visitor cannot tell a slow job from a
            stuck one. But the wait line four rows down now carries a live clock,
            and a clock needs the estimate beside it or the reader is comparing
            0:42 against a number in a different paragraph. Having both said it
            was worse still: this quoted "about a minute" while that quoted "1 to
            2 minutes", six lines apart, on the screen where a stranger decides
            whether this thing is careful. One estimate, next to the counter. */}
        <p className="mt-1 text-sm text-slate">
          {streaming ? "Working through your site now." : "Here is what came back."}
        </p>
      </header>

      {/* Collapses to a compact receipt once there is something to read, so the
          finished report gets the room rather than the progress list. */}
      <div className={`shrink-0 ${ready ? "mt-4" : "mt-6"}`}>
        <AnalysisChecklist progress={shown} streaming={streaming} compact={ready} />
      </div>

      {/* ⚠️ ONLY WHILE THE READ IS RUNNING, AND ONLY BELOW THE LIST. The report
          fills this space the moment it lands, so the character has the panel to
          itself for exactly as long as there is nothing else to look at and not
          one frame longer. See BlottieTrail for why decoration is allowed here
          when the house rule says motion is evidence. */}
      {streaming && <BlottieTrail />}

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
