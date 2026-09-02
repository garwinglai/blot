"use client";

import { useEffect, useState } from "react";
import { ArrowLeftIcon, PlusIcon } from "@heroicons/react/24/outline";
import { SkeletonBar, SkeletonBlock } from "@/components/ui";
import CompetitorReport from "@/components/features/research/CompetitorReport";
import useNDJSONStream from "@/hooks/useNDJSONStream";
import { useBrandKit } from "@/hooks/brand/useBrandKit";
import {
  useResearchRuns,
  useResearchRun,
  refreshResearchRuns,
} from "@/hooks/research/useResearchRuns";
import ResearchHistory from "./ResearchHistory";
import ResearchForm from "./ResearchForm";
import ResearchProgress from "./ResearchProgress";

/**
 * Blot's Research: the deep read of a competitive set.
 *
 * ⚠️ THE FIRST RUN AN OWNER SEES IS USUALLY ONE THEY NEVER STARTED. The signup
 * flow researches their competitors before the account exists, and the claim
 * writes that in as run #1 — so an account that has never opened this tab still
 * opens on a real report about its own market, with the patterns that were
 * walled behind the signup now readable. The source line says where it came
 * from, because otherwise the best moment in the product reads as a bug.
 *
 * ⚠️ THREE SCREENS, AND WHICH ONE SHOWS IS DERIVED FROM ONE PIECE OF STATE: the
 * run that is selected. None selected is the form, a stream in flight is the
 * checklist, a selection is that report. A second "mode" flag beside the stream
 * status is how those two disagree and the panel shows a form over a finished
 * run.
 *
 * ⚠️ NOTHING IS SELECTED WHEN THE PANEL OPENS, AND THAT IS DELIBERATE. It used to
 * fall back to the newest run, so the surface for STARTING research opened on
 * research already done and the way to begin was to dismiss what was there.
 * Opening is a fresh start; the newest run is one click away in the header list,
 * which is why that list now shows from the FIRST run rather than the second.
 *
 * ⚠️ THE SELECTED RUN IS LOCAL STATE, NOT panelData. A panelData key the URL does
 * not carry is deleted a tick after it is set (see project_panel_data_url_echo),
 * so a half-measure would look like the selection randomly resetting. Deep
 * linking a run needs its own param in syncUrl, the way the audit id has one.
 */
export default function BlotResearchTab({ openKey = 0 }) {
  const { runs, latest, retentionDays, isLoading } = useResearchRuns();
  const { business } = useBrandKit();
  // The run on screen. null is the form — see the note on the three screens.
  const [selectedId, setSelectedId] = useState(null);
  // Where "New research" was clicked FROM, so Back has somewhere to go. Null on
  // a fresh open, which is why Back does not appear there: nothing was left.
  const [returnTo, setReturnTo] = useState(null);
  const [subject, setSubject] = useState(null);
  // What KIND of run is in flight, so the checklist lists the phases this run
  // will actually go through rather than a generic set.
  const [namedRun, setNamedRun] = useState(false);

  const stream = useNDJSONStream("/api/research/runs");
  const running = stream.status === "streaming";

  const activeId = selectedId;

  /**
   * ⚠️ THE NEWEST RUN ARRIVES WITH THE LIST, SO THE COMMON OPEN FETCHES ONCE.
   * The detail call cannot start until the list names an id, so serving the
   * default selection from `latest` is what removes a whole round trip of
   * skeleton from opening the panel. Passing null as the SWR key is what stops
   * the second request happening anyway.
   */
  const servedByLatest = !!latest && activeId === latest.id;
  const {
    run: fetchedRun,
    isLoading: loadingFetched,
    error: runError,
  } = useResearchRun(servedByLatest ? null : activeId);
  const run = servedByLatest ? latest : fetchedRun;
  const loadingRun = servedByLatest ? false : loadingFetched;

  /**
   * ⚠️ THE NEW RUN IS SELECTED HERE RATHER THAN INSIDE THE SUBMIT HANDLER. The
   * row has to exist in the history list before selecting it means anything, and
   * that list is refetched by refreshResearchRuns — so selecting it in the same
   * tick as the result arrives races the refetch and lands on a run the list has
   * never heard of. Reacting to the result instead is what makes the report open
   * on the thing that was just made.
   */
  useEffect(() => {
    const made = stream.result?.run;
    if (!made) return;
    refreshResearchRuns();
    setSelectedId(made.id);
    setReturnTo(null);
  }, [stream.result]);

  /**
   * ⚠️ EVERY OPEN LANDS ON THE FORM. Not just the first: the panel is kept
   * mounted with its display toggled, so without this the tab comes back showing
   * whatever report was last read — which is the state this surface exists to
   * get you OUT of. A run in flight is the one thing that survives, because
   * closing the panel does not cancel it and coming back to a blank form would
   * suggest it had been thrown away.
   */
  useEffect(() => {
    if (!openKey) return;
    setSelectedId(null);
    setReturnTo(null);
  }, [openKey]);

  const start = ({ productId, competitors, keywords }) => {
    /**
     * ⚠️ THE CHECKLIST NAMES WHAT IS ACTUALLY BEING SEARCHED. Only one side of
     * the form is sent, so whichever arrived is the subject — falling through to
     * the business name while the run searches three phrases the owner typed
     * would describe a different job from the one they are waiting on.
     */
    setSubject(
      competitors.length ? competitors.map((c) => c.page_name).join(", ")
        : keywords?.length ? keywords.join(", ")
          : null,
    );
    setNamedRun(competitors.length > 0);
    stream.start({ productId, competitors, keywords, country: "US" });
  };

  const businessName = business?.business_name || null;
  const hasRuns = runs.length > 0;
  const showForm = !running && !selectedId;
  // Back only exists when something was actually left behind, and only while
  // that run is still in the list — a deleted one is not somewhere to return to.
  const canGoBack = !!returnTo && runs.some((r) => r.id === returnTo);

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      {/* ⚠️ THE CHROME PAINTS ON FRAME ONE. Only the report below skeletons —
          returning early on isLoading would blank the whole tab, including the
          controls that are usable the moment the list arrives.

          ⚠️ THE HEADER SURVIVES THE FORM, and that is the whole reason past
          research is reachable — now doubly so, because the form is where every
          open lands. The one screen where an owner is about to SPEND on a run
          must not also be the screen with no way to see they already paid for
          that run last week. The list stays put on the right; the title slot
          holds a way back, when there is somewhere to go back to.

          It sits a row below the tabs, so it clears the panel's close X
          (absolute top-3 right-3) without needing padding of its own. */}
      {hasRuns && !running && (
        <header className="mb-3 flex items-center gap-2 pl-1">
          <div className="min-w-0 flex-1">
            {showForm ? (
              canGoBack && (
                <button
                  type="button"
                  onClick={() => { setSelectedId(returnTo); setReturnTo(null); }}
                  className="inline-flex items-center gap-1 text-[12px] text-slate transition-colors hover:text-ink"
                >
                  <ArrowLeftIcon className="h-3.5 w-3.5" />
                  Back
                </button>
              )
            ) : (
              <h3 className="truncate text-[15px] font-semibold text-ink">
                {run?.subject || runs.find((r) => r.id === activeId)?.subject || "Competitor research"}
              </h3>
            )}
          </div>
          {!showForm && (
            <button
              type="button"
              onClick={() => { setReturnTo(selectedId); setSelectedId(null); }}
              /**
               * ⚠️ SOLID, BECAUSE IT IS THE ONE CONTROL HERE THAT DOES SOMETHING
               * NEW — and it sits beside a control that merely looks something up.
               * Both were the same grey text, so the button that SPENDS money and
               * the button that browses what you already own were indistinguishable
               * at a glance and a click apart. Filled versus quiet is the whole
               * distinction: one starts work, the other opens a list.
               */
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-ink px-2.5 py-1 text-[12px] font-medium text-paper transition-opacity hover:opacity-90"
            >
              {/* ⚠️ "NEW RESEARCH", NOT "NEW". The sidebar's own New button starts
                  a new CHAT, and two controls a few hundred pixels apart both
                  reading "New" is a coin flip about what you are about to lose.
                  Found by a test that meant to click this one and started a chat
                  instead. */}
              <PlusIcon className="h-3.5 w-3.5" />
              New research
            </button>
          )}
          <ResearchHistory
            runs={runs}
            activeId={activeId}
            onSelect={(id) => { setSelectedId(id); setReturnTo(null); }}
            retentionDays={retentionDays}
          />
        </header>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-10">
        {running && (
          <ResearchProgress
            progress={stream.progress}
            subject={subject || businessName}
            named={namedRun}
          />
        )}

        {showForm && (
          <ResearchForm
            businessName={businessName}
            onRun={start}
            running={running}
            error={stream.status === "error" ? stream.error : null}
          />
        )}

        {!showForm && !running && (loadingRun || (isLoading && !run)) && <ReportSkeleton />}

        {/* ⚠️ A REPORT THAT FAILS TO LOAD MUST SAY SO. Without this the tab has a
            state where the list has rows, the detail fetch has failed, and every
            other branch is false — so the panel renders an empty column that
            reads as "your research is gone". Deleting a run in another tab is
            enough to reach it. */}
        {!showForm && !running && runError && !loadingRun && (
          <p className="px-1 py-8 text-center text-sm leading-relaxed text-slate">
            Couldn&rsquo;t open that research.
            <br />
            <span className="text-slate">Pick another from the list, or try again.</span>
          </p>
        )}

        {!showForm && !running && run && !loadingRun && (
          <>
            <RunMeta run={run} />
            {/* summaryFirst: the owner already bought the argument and came
                back to work, so the read and the charts lead. The pre-signup
                surface keeps the opposite order on purpose — see
                CompetitorReport. */}
            <CompetitorReport competitors={run} businessName={businessName} summaryFirst />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Where this run came from and what it searched.
 *
 * ⚠️ THE SOURCE LINE EXISTS FOR EXACTLY ONE CASE and it is the common one: a
 * brand-new account opening on research it never asked for. Without a sentence
 * saying it came from the signup analysis, the best moment in the product reads
 * as a bug.
 */
function RunMeta({ run }) {
  const terms = Array.isArray(run.keywords) ? run.keywords : [];
  const named = Array.isArray(run.named_competitors) ? run.named_competitors : [];
  return (
    <div className="mb-6 space-y-2">
      {terms.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] text-slate">Searched</span>
          {terms.map((t) => (
            <span
              key={t}
              className="rounded-full bg-ink/[0.07] px-2.5 py-1 text-[12.5px] font-medium leading-none text-ink"
            >
              {t}
            </span>
          ))}
        </div>
      )}
      <p className="text-[12.5px] leading-relaxed text-slate">
        {run.source === "onboarding" ? "From the analysis Blot ran when you signed up. " : ""}
        {named.length > 0 ? "You named these brands. " : ""}
        Longest-running ads first, because Meta publishes no spend or click-through.
      </p>
    </div>
  );
}

/** Only the data skeletons. Shapes match the report so nothing jumps on arrival. */
function ReportSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <SkeletonBar className="h-4 w-2/3" />
      {[0, 1].map((i) => (
        <div key={i} className="space-y-3">
          <SkeletonBar className="h-4 w-1/3" />
          <div className="grid grid-cols-1 gap-3 @[26rem]:grid-cols-2 @[46rem]:grid-cols-3">
            <SkeletonBlock className="aspect-[4/5]" />
            <SkeletonBlock className="aspect-[4/5]" />
            <SkeletonBlock className="aspect-[4/5]" />
          </div>
        </div>
      ))}
    </div>
  );
}
