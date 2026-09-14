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
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

/**
 * The left half: what Blot found, in two tabs.
 *
 * ⚠️ The checklist is not a loading state, it's the first thing this panel
 * shows. A spinner for ninety seconds says "wait" and nothing else; a list of
 * sentences ticking off says what's being done and roughly how much is left,
 * on the one screen where a stranger is deciding whether this thing is real.
 * It stays visible above the tabs even after both halves land, as the receipt
 * for the minute they just spent.
 *
 * ⚠️ The report appears when the whole analysis is done, not as each half
 * lands. Opening on the first half to arrive leaves an empty panel less time,
 * but the brand kit sliding in under a checklist still spinning on the second
 * half makes the finished-looking report look like it's missing a tab, with
 * no way to tell whether it's still coming. A report that arrives whole, once,
 * is the better trade — the gap isn't empty, it's the checklist doing its job.
 *
 * ⚠️ The panel chrome paints on frame one. Title, wait line and every
 * checklist row are present immediately, greyed where there's no data yet.
 * Only data skeletons, never a blank panel — see project_panel_loading_states.
 * The tabs are the exception, chrome for content that doesn't exist yet: they
 * arrive with the report, all at once, per the note above.
 */

/**
 * ⚠️ Competitors is behind a kill switch — see competitorResearchEnabled.js.
 * The tab is filtered out rather than deleted, and `hasCompetitors` below is
 * forced false with it, so a lead row written while the feature was on
 * doesn't open a tab that no longer renders.
 */
const TABS = [
  { id: "brand", label: "Brand kit" },
  // ⚠️ Same treatment, same reason — see landingPageEnabled.js. `hasAudit`
  // below is forced false with it, so a lead row written while the feature
  // was on doesn't land the panel on a tab that no longer renders.
  ...(LANDING_PAGE_ENABLED ? [{ id: "page", label: "Page analysis" }] : []),
  ...(COMPETITOR_RESEARCH_ENABLED ? [{ id: "competitors", label: "Competitors" }] : []),
];

export default function LeadPanel({ lead, patchLead, progress, streaming, onUnlock }) {
  /**
   * ⚠️ Read-only before signup — see the note at the top of useLeadBrandKit.
   * The hook is half of it (no writes) and ReadOnlyFields in LeadBrandKit is
   * the other (no editable controls). Both, because either one alone leaves a
   * field that looks live and silently discards what you type.
   */
  const brandKit = useLeadBrandKit({ lead, patchLead, readOnly: true });

  /**
   * ⚠️ The stream while it runs, the row after it. Live progress is the only
   * thing that knows what's happening right now; the row is the only thing
   * that survives a reload. Reading the stream alone means a refresh shows
   * five empty rows on a finished analysis — see progressFromLead.
   */
  const shown = progress?.length ? progress : progressFromLead(lead);
  const [tab, setTab] = useState("brand");

  const hasBrand = Boolean(lead?.brand);
  const hasAudit = LANDING_PAGE_ENABLED && Boolean(lead?.audit);
  /**
   * ⚠️ Gated on the search having run, not on it having found anyone: a run
   * that searched many terms and correctly found nobody worth showing is a
   * different thing from a broken tab, and a greyed-out tab reads as broken.
   * The tab says what was tried and offers a deeper search after signup. A
   * lead from before this feature has no column at all and correctly gets no
   * tab.
   */
  const hasCompetitors = COMPETITOR_RESEARCH_ENABLED && Boolean(lead?.competitors);
  /**
   * ⚠️ `!streaming` is the gate, so nothing opens until every step has
   * landed. See the note at the top of this file: half a report under a live
   * checklist looks like a report with a piece missing.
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
        <h2 className="text-2xl font-semibold tracking-tight text-ink">What Blot found</h2>
        {/* ⚠️ The duration lives in AnalysisWait and must not come back here:
            the wait line further down carries a live clock, and a clock needs
            the estimate right beside it, not in a different paragraph up top
            where the two numbers could ever disagree. One estimate, next to
            the counter. */}
        <p className="mt-1.5 text-base text-slate">
          {streaming ? "Working through your site now." : "Here is what came back."}
        </p>
      </header>

      {/* Collapses to a compact receipt once there is something to read, so the
          finished report gets the room rather than the progress list. */}
      <div className={`shrink-0 ${ready ? "mt-5" : "mt-8"}`}>
        <AnalysisChecklist progress={shown} streaming={streaming} compact={ready} />
      </div>

      {/* ⚠️ Only while the read is running, and only below the list: the report
          fills this space the moment it lands, so the character has the panel
          to itself for exactly as long as there's nothing else to look at and
          not one frame longer. See BlottieTrail for why decoration is allowed
          here when the house rule says motion is evidence. */}
      {streaming && <BlottieTrail />}

      {ready && (
        <>
          <div className="mt-5 flex shrink-0 items-center gap-5 border-b border-silver/20">
            {/* ⚠️ On the tab row, not the panel title, so it sits level with
                "Brand kit", the heading for the thing it's actually a status
                about, rather than making a claim about the whole panel.

                A status, not a sentence: a chip on a heading row is the shape
                people already parse as "the state of what you're looking at",
                so it's read without being read.

                ⚠️ Tint plus a dot, not a solid fill: a filled pill with a
                medium-weight label next to a tab strip reads as a button and
                invites a click that does nothing. A tint carries the same
                colour at the same glance-distance without the affordance, and
                the dot is the vocabulary this app already uses for state (see
                format.js and ConstraintBanner). Nothing else on this panel is
                apricot, which is why it still reads.

                ⚠️ `apricot-deep` for the label, not the plain fill: apricot is
                a background colour that measures under 2:1 on light paper, and
                `-deep` is the member pushed past 4.5:1 in whichever theme is
                active, needing no `dark:` partner. See the palette notes in
                globals.css.

                ⚠️ No padlock on it: the lock in this flow means one specific
                thing, you haven't paid for this yet (see LockedCard), and every
                wall in the flow uses it. One here would say the brand kit is
                behind the signup wall, when it's the free half.

                `mb-1.5` matches the tabs' own `pb-1.5`, so the chip sits on the
                tab labels' line rather than on the border under them. */}
            <span className="order-last ml-auto mb-1.5 inline-flex shrink-0 items-center gap-1.5 rounded-full bg-apricot/20 px-2.5 py-1 text-xs font-medium text-apricot-deep">
              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-apricot-deep" />
              Can edit in app
            </span>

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
