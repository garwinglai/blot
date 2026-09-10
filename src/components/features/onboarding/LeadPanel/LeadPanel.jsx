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
  // ⚠️ SAME TREATMENT, SAME REASON — see landingPageEnabled.js. `hasAudit` below
  // is forced false with it, so a lead row written while the feature was on does
  // not land the panel on a tab that no longer renders.
  ...(LANDING_PAGE_ENABLED ? [{ id: "page", label: "Page analysis" }] : []),
  ...(COMPETITOR_RESEARCH_ENABLED ? [{ id: "competitors", label: "Competitors" }] : []),
];

export default function LeadPanel({ lead, patchLead, progress, streaming, onUnlock }) {
  /**
   * ⚠️ READ-ONLY BEFORE SIGNUP — see the note at the top of useLeadBrandKit for
   * why this reversed. The hook is half of it (no writes) and ReadOnlyFields in
   * LeadBrandKit is the other (no editable controls). Both, because either one
   * alone leaves a field that looks live and silently discards what you type.
   */
  const brandKit = useLeadBrandKit({ lead, patchLead, readOnly: true });

  /**
   * ⚠️ THE STREAM WHILE IT RUNS, THE ROW AFTER IT. Live progress is the only
   * thing that knows what is happening right now; the row is the only thing that
   * survives a reload. Reading the stream alone meant a refresh showed five
   * empty rows on a finished analysis — see progressFromLead.
   */
  const shown = progress?.length ? progress : progressFromLead(lead);
  const [tab, setTab] = useState("brand");

  const hasBrand = Boolean(lead?.brand);
  const hasAudit = LANDING_PAGE_ENABLED && Boolean(lead?.audit);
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
        <h2 className="text-2xl font-semibold tracking-tight text-ink">What Blot found</h2>
        {/* ⚠️ THE DURATION MOVED TO AnalysisWait AND MUST NOT COME BACK HERE.
            It was right to state a length — a checklist with no stated length
            reads as open-ended, and the visitor cannot tell a slow job from a
            stuck one. But the wait line four rows down now carries a live clock,
            and a clock needs the estimate beside it or the reader is comparing
            0:42 against a number in a different paragraph. Having both said it
            was worse still: this quoted "about a minute" while that quoted "1 to
            2 minutes", six lines apart, on the screen where a stranger decides
            whether this thing is careful. One estimate, next to the counter. */}
        <p className="mt-1.5 text-base text-slate">
          {streaming ? "Working through your site now." : "Here is what came back."}
        </p>
      </header>

      {/* Collapses to a compact receipt once there is something to read, so the
          finished report gets the room rather than the progress list. */}
      <div className={`shrink-0 ${ready ? "mt-5" : "mt-8"}`}>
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
            {/* ⚠️ ON THE TAB ROW, NOT THE PANEL TITLE, so it sits level with
                "Brand kit" — the heading for the thing it is actually a status
                about. Beside "What Blot found" it was making a claim about the
                whole panel, including the checklist above it, which nobody was
                ever going to edit.

                ⚠️ A STATUS, NOT A SENTENCE. Set as a line of prose it read as
                one more thing to get through on a panel already dense with them.
                A chip on a heading row is the shape people already parse as "the
                state of what you are looking at", so it is read without being
                read.

                ⚠️ TINT PLUS A DOT, NOT A SOLID FILL, AND IT GOT THERE THE LONG
                WAY. It shipped as slate on `bg-raised` and was invisible; solid
                apricot fixed that and went too far the other way — a filled pill
                with a medium-weight label two inches from a tab strip is a
                BUTTON, and it invited a click that does nothing. A tint carries
                the same colour at the same glance-distance without the
                affordance, and the dot is the vocabulary this app already uses
                for state (see format.js and ConstraintBanner). Nothing else on
                this panel is apricot, which is why it still reads.

                ⚠️ `apricot-deep` FOR THE LABEL, AND THE PLAIN FILL IS A DARK-MODE
                BUG WAITING TO HAPPEN. apricot is a background: it measures under
                2:1 on light paper. The `-deep` member is the one pushed past
                4.5:1 in whichever theme is active, so it needs no `dark:`
                partner. See the palette notes in globals.css.

                ⚠️ AND NO PADLOCK ON IT. The lock in this flow means one specific
                thing — you have not paid for this yet, see LockedCard — and
                every wall in the flow uses it. Putting one here would say the
                brand kit is behind the signup wall, when it is the free half.

                ⚠️ `mb-1.5` MATCHES THE TABS' OWN `pb-1.5`, so the chip sits on
                the tab labels' line rather than on the border under them. */}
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
