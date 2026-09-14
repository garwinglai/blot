"use client";

import { useEffect, useState } from "react";
import { ArrowLeftIcon, PlusIcon } from "@heroicons/react/24/outline";
import { SkeletonBar, SkeletonBlock, Button } from "@/components/ui";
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
 * The first run an owner sees is often one the signup flow ran before the
 * account existed, claimed in as their first run. RunMeta's source line says so.
 *
 * ⚠️ Which of three screens shows is derived from the selected run and the
 * stream: none selected is the form, a stream in flight is the checklist, a
 * selection is that report. A separate mode flag would be able to disagree.
 *
 * Nothing is selected when the panel opens. Opening is a fresh start, and past
 * runs are one click away in the header list.
 *
 * ⚠️ The selected run is local state, not panelData. A panelData key the URL does
 * not carry is deleted a tick after it is set, so deep linking a run needs its
 * own param in syncUrl, the way the audit id has one.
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

  // The newest run arrives with the list, so it is served from `latest` without
  // a detail fetch. A null SWR key stops the second request.
  const servedByLatest = !!latest && activeId === latest.id;
  const {
    run: fetchedRun,
    isLoading: loadingFetched,
    error: runError,
  } = useResearchRun(servedByLatest ? null : activeId);
  const run = servedByLatest ? latest : fetchedRun;
  const loadingRun = servedByLatest ? false : loadingFetched;

  // ⚠️ The new run is selected in reaction to the stream result, not inside the
  // submit handler. Selecting it there races refreshResearchRuns and lands on a
  // run the history list does not have yet.
  useEffect(() => {
    const made = stream.result?.run;
    if (!made) return;
    refreshResearchRuns();
    setSelectedId(made.id);
    setReturnTo(null);
  }, [stream.result]);

  /**
   * ⚠️ Every open lands on the form. The panel stays mounted with its display
   * toggled, so there is no unmount to reset it. A run in flight survives,
   * because closing the panel does not cancel it.
   */
  useEffect(() => {
    if (!openKey) return;
    setSelectedId(null);
    setReturnTo(null);
  }, [openKey]);

  const start = ({ productId, competitors, keywords }) => {
    // The checklist names what is actually being searched. Only one side of the
    // form is sent, so whichever arrived is the subject.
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
      {/* The chrome paints on frame one. Only the report below skeletons.

          ⚠️ The header must render while the form is open, so past research stays
          reachable on the screen where an owner is about to spend on a run.

          It sits a row below the tabs, so it clears the panel's close X
          (absolute top-3 right-3) without needing padding of its own. */}
      {hasRuns && !running && (
        <header className="mb-3 flex items-center gap-2 pl-1">
          <div className="min-w-0 flex-1">
            {showForm ? (
              canGoBack && (
                <Button
                  variant="subtle"
                  size="xs"
                  icon={ArrowLeftIcon}
                  onClick={() => { setSelectedId(returnTo); setReturnTo(null); }}
                  className="-ml-2.5"
                >
                  Back
                </Button>
              )
            ) : (
              <h3 className="truncate text-[15px] font-semibold text-ink">
                {run?.subject || runs.find((r) => r.id === activeId)?.subject || "Competitor research"}
              </h3>
            )}
          </div>
          {/* Solid, because it starts paid work, beside the quiet history list.
              Not labelled just "New": the sidebar's New button starts a chat. */}
          {!showForm && (
            <Button
              size="xs"
              icon={PlusIcon}
              onClick={() => { setReturnTo(selectedId); setSelectedId(null); }}
              className="shrink-0"
            >
              New research
            </Button>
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

        {/* ⚠️ A report that fails to load must say so. Otherwise every other branch
            is false and the panel renders an empty column that reads as "your
            research is gone", e.g. after a run is deleted in another tab. */}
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
 * Where this run came from and what it searched. The source line tells a new
 * account that research it never asked for came from the signup analysis.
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
