"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowsPointingOutIcon, ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { SkeletonBar, SkeletonBlock, SkeletonRows } from "@/components/ui";
import { useLandingAudits, useLandingAudit, runLandingAudit } from "@/hooks/landingPage/useLandingAudits";
import { useTutorialGate } from "@/components/features/tutorial/useTutorialGate";
import TutorialGateToast from "@/components/features/tutorial/TutorialGateToast";
import AnalyzeForm from "./AnalyzeForm";
import AuditReport from "./AuditReport";
import AuditHistory from "./AuditHistory";
import AnalyzingChecklist from "./AnalyzingChecklist";

/**
 * The Landing Page panel: paste a page, get a media buyer's read of it.
 *
 * Two screens, not a wizard. The start screen is one centered column — mascot, one line, the input,
 * and what Blot will look at — because a screen with a single job should look like it has one. A
 * report is the other screen.
 *
 * The selected audit id lives in panelData, which is what puts it in the URL AND what carries it
 * into the chat prompt, so "what should I fix first?" answers from the report on screen rather than
 * re-reading the page.
 */
export default function LandingPanel({ panelData }) {
  const { openPanel } = useWorkspace();
  const { audits, retentionDays, mutate } = useLandingAudits();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);

  const activeId = panelData?.auditId || null;
  const { audit, previous, isLoading } = useLandingAudit(activeId);

  /**
   * The full-page view.
   *
   * ⚠️ OPENED FROM UP HERE, RENDERED DOWN THERE. The trigger belongs beside the page's name, where
   * someone looking at the report reaches for it; the drawer itself belongs in the report, which is
   * the only thing that knows which finding is selected and therefore where to scroll to. Splitting
   * them is what lets the drawer land on the finding you were reading instead of the top.
   */
  const [drawer, setDrawer] = useState(false);
  // What this audit actually captured, so nothing offers a device it cannot draw.
  const devices = ["mobile", "desktop"].filter((v) => audit?.shot_paths?.[v]?.path);

  // A different report has different pictures. Leaving it open would show the last page's.
  useEffect(() => setDrawer(false), [activeId]);

  const select = useCallback((id) => {
    setError(null);
    openPanel("landing", id ? { auditId: id } : {});
  }, [openPanel]);

  // A report deleted or pruned out from under the panel would otherwise leave a permanent spinner.
  useEffect(() => {
    if (activeId && !isLoading && !audit) select(null);
  }, [activeId, isLoading, audit, select]);

  /**
   * Arriving with nothing selected opens the newest read.
   *
   * ⚠️ THE RAIL AND THE CHAT ROW USED TO LAND SOMEWHERE DIFFERENT, and only one
   * of them was right. A chat card passes `{ auditId }` and lands on that report;
   * the rail passes nothing, so somebody with a finished analysis clicked
   * "Landing page" and got the start screen — the panel offering to run a read it
   * had already run. The tutorial says "here is my read" directly above that row.
   *
   * ⚠️ ONCE PER MOUNT, WHICH IS WHAT KEEPS "NEW ANALYSIS" REACHABLE. `select(null)`
   * is how the owner deliberately gets back to the start screen, and without the
   * ref this effect would drag them straight back to the report they just left.
   * Audits come back newest-first (api/landing-page/audits orders on created_at
   * desc), so [0] is the most recent.
   */
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (autoSelectedRef.current) return;
    if (panelData?.auditId) { autoSelectedRef.current = true; return; }
    const latest = audits?.[0]?.id;
    // No audits yet means the start screen IS the right answer. Stay unlatched so
    // the first read this panel runs still lands on its own report.
    if (!latest) return;
    autoSelectedRef.current = true;
    select(latest);
  }, [panelData?.auditId, audits, select]);

  /**
   * The in-flight read, so Cancel can stop it. A ref rather than state: nothing renders from it, and
   * it must be readable by the cancel handler without waiting for a re-render.
   */
  const abortRef = useRef(null);

  /**
   * ⚠️ THE WALKTHROUGH ALREADY RAN ONE, AND ITS STEP IS TO READ IT. The tutorial
   * analyses the owner's page for them in the background and then opens this
   * panel on that report — so a second run here spends credits re-reading the
   * page they were sent to look at, and the copy beside it ("you can run it
   * yourself any time") is about after the tour, not during it.
   */
  const gate = useTutorialGate();

  const analyze = async (input) => {
    if (gate.block()) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      /**
       * ⚠️ A RE-ANALYSIS HAS TO RE-MEASURE, AND IT WAS NOT. The speed cache holds a reading for 24
       * hours, so clicking analyze again on a page you just fixed handed back the number from
       * BEFORE the fix — telling the owner their work did nothing, which is the one outcome the
       * cache's own header calls out as worse than never showing a number at all. It also meant a
       * row stored before desktop was measured never gained a desktop reading, so the phone-versus-
       * hosting diagnosis silently never appeared.
       *
       * First look at a URL still uses the cache: there is nothing to compare against yet, and a
       * cold PageSpeed pass can run to 35 seconds.
       */
      const seen = (audits || []).some((a) => sameUrl(a.url, input.url));
      const created = await runLandingAudit({ ...input, forceFresh: seen }, { signal: controller.signal });
      await mutate();
      if (created?.id) select(created.id);
    } catch (err) {
      // A cancel is not a failure and must not leave an error on screen. Everything else is.
      if (err.name === "AbortError") return;
      // 402 is the billing modal's business, not an inline message it would duplicate.
      setError(err.status === 402 ? "You're out of credits." : err.message);
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  };

  // Dropping the connection is what aborts the server's work too — see the analyze route.
  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  };

  // Leaving the panel mid-read should not leave a request running for a screen nobody is on.
  useEffect(() => () => abortRef.current?.abort(), []);

  return (
    // ⚠️ THE REPORT WAS RUNNING EDGE TO EDGE. At `p-3` the findings started a few pixels from the
    // panel wall and the eye had nothing to rest against, which is most of why a clean list read as
    // cramped. Wider gutters cost a little width and buy the whole page room to breathe.
    <div className="flex flex-col h-full overflow-hidden px-5 py-4">
      <div className="mb-4 shrink-0">
        {activeId ? (
          /**
           * The report keeps the panel's name and gains the page's.
           *
           * ⚠️ THE IDENTITY BLOCK IS STICKY AND THE REPORT SCROLLS UNDER IT. Which page this is
           * about has to survive scrolling to the bottom of a long list of findings, so the label,
           * the host, the address and the way out all live up here rather than in the scroll area.
           */
          <>
            <button
              type="button"
              onClick={() => select(null)}
              className="inline-flex items-center gap-1 text-[12px] text-slate hover:text-ink transition-colors"
            >
              <ArrowLeftIcon className="w-3.5 h-3.5" />
              Analyze another page
            </button>
            {/* ⚠️ THE PAGE'S NAME WAITED ON THE FETCH AND DID NOT NEED TO. Opening
                a report drew the back-link over a full-height grey block with
                nothing saying which page it was about, then the whole identity
                block appeared and pushed the report down. The "Page analyzed"
                label is a constant, so it paints now and the address fills in
                on the line already reserved for it. */}
            {isLoading && !audit?.url && (
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-medium text-slate uppercase tracking-wide">Page analyzed</p>
                  <SkeletonBar className="mt-1.5 h-[17px] w-2/3" />
                </div>
              </div>
            )}
            {audit?.url && (
              /**
               * ⚠️ THE ADDRESS IS THE HEADING AND THE HEADING IS THE LINK. This showed the host in
               * large type with the full URL repeated underneath it — the same fact twice, one of
               * them clickable, so the owner had to notice which. One line, and the thing they can
               * act on is the thing they read.
               *
               * ⚠️ "SEE THE PAGE" SITS ON THIS ROW, NOT THE ONE ABOVE. Ranged right on the back-link
               * row it collided with the panel's own close button — two controls overlapping in the
               * same corner, one of them the way out of the panel entirely. Down here it has the
               * corner to itself and lands beside the page it opens.
               */
              <div className="mt-3 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10.5px] font-medium text-slate uppercase tracking-wide">Page analyzed</p>
                  <a
                    href={audit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 flex items-center gap-1.5 max-w-full text-[17px] font-semibold text-ink leading-tight hover:text-plum transition-colors"
                  >
                    <span className="truncate">{audit.url}</span>
                    <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </div>
                {devices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDrawer(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-silver px-2.5 py-1 text-[12px] font-medium text-slate hover:text-ink hover:border-slate/40 transition-colors"
                  >
                    <ArrowsPointingOutIcon className="w-3.5 h-3.5" />
                    See the page
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-ink">Landing Page</h2>
            <div className="mt-1">
              <AuditHistory
                audits={audits}
                activeId={activeId}
                onSelect={select}
                retentionDays={retentionDays}
              />
            </div>
          </>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {activeId ? (
          isLoading ? (
            <div className="h-full overflow-hidden" role="status" aria-label="Loading report">
              <div className="grid grid-cols-3 gap-2">
                <SkeletonBlock className="h-16" />
                <SkeletonBlock className="h-16" />
                <SkeletonBlock className="h-16" />
              </div>
              <SkeletonRows rows={5} thumb={false} label="Loading findings" className="mt-4" />
            </div>
          ) : (
            <AuditReport
              audit={audit}
              previous={previous}
              devices={devices}
              drawerOpen={drawer}
              onCloseDrawer={() => setDrawer(false)}
            />
          )
        ) : (
          /**
           * ONE COLUMN, ONE WIDTH, EVERYTHING ALIGNED TO IT.
           *
           * The screen looked assembled because nothing shared an edge: a centred mascot, a
           * centre-wrapped list, a max-w-lg form and centred helper text each found their own
           * alignment. Now a single max-w-xl column owns the left and right edge and every block
           * fills it, so the eye has one vertical line to follow instead of four.
           *
           * The heading is the only centred thing, because it is the only thing that is a heading.
           */
          // Sits above centre: dead-centred in a tall panel left a void above the title, and the
          // form now has enough height of its own that centring would push it low on the screen.
          <div className="h-full overflow-y-auto flex items-start justify-center px-6 pt-[7vh] pb-10">
            <div className="w-full max-w-xl">
              <h3 className="text-[24px] font-semibold text-ink text-center leading-tight tracking-tight">
                {running ? "Reading your page" : "Analyze your landing page"}
              </h3>
              {/* One sentence on what this is FOR. The title names the screen; this says why an
                  owner would use it, which is the part that decides whether they paste a URL. */}
              {!running && (
                <p className="mt-2 text-[13px] text-slate text-center leading-snug max-w-md mx-auto">
                  Blot opens your page on a phone and a desktop, reads every screen, and tells you
                  what to change before you pay for traffic.
                </p>
              )}

              {running ? (
                <div className="mt-7 flex flex-col items-center gap-5">
                  <AnalyzingChecklist />
                  <button
                    type="button"
                    onClick={cancel}
                    className="text-[12.5px] font-medium text-slate hover:text-ink underline underline-offset-2 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                /* ⚠️ NO RULE ABOVE THE FORM ANY MORE, AND NOTHING REPLACED IT. There used to be a
                   row of three "what we check" tiles here, and the border-t under them earned its
                   line by saying "that was context, this is the thing to do". With the tiles gone
                   the screen is a heading, one sentence and the box to fill in — one unit — and a
                   rule through it would only split the sentence from the field it explains. */
                <div className="mt-7">
                  <AnalyzeForm onAnalyze={analyze} running={running} error={error} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <TutorialGateToast gate={gate} />
    </div>
  );
}

/**
 * Two addresses the owner would call the same page.
 *
 * ⚠️ COMPARED LOOSELY ON PURPOSE, AND THE COST OF BEING WRONG IS ASYMMETRIC. History stores the
 * NORMALIZED url while the box holds whatever was typed, so an exact match would miss "blot.dev"
 * against "https://blot.dev" and quietly skip the re-measure. A false match costs one extra
 * PageSpeed run; a miss costs the owner a stale number presented as a fresh one.
 */
function sameUrl(a, b) {
  const bare = (u) => String(u || "").trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  return !!bare(a) && bare(a) === bare(b);
}
