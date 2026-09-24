"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowsPointingOutIcon, ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { SkeletonBar, SkeletonBlock, SkeletonRows, Button } from "@/components/ui";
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
 * Two screens, not a wizard: the start screen and a report.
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
  /**
   * Opened to read ONE page, from the campaign that page belongs to — so it is that page's
   * report and not the page tool. No way out to another read, and no auto-select behind it:
   * the audit it was given is the only one it is about.
   */
  const only = !!panelData?.auditOnly;
  const { audit, previous, isLoading } = useLandingAudit(activeId);

  // The full-page view. Opened from the header beside the page's name, rendered by AuditReport.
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
   * Arriving with nothing selected (the rail passes no auditId) opens the newest read.
   *
   * ⚠️ Once per mount, so `select(null)` can still reach the start screen without
   * this effect dragging the owner back. Audits come back newest-first
   * (api/landing-page/audits orders on created_at desc), so [0] is the most recent.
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

  // Running is refused during the walkthrough, which already analyses the owner's
  // page. A second run would spend credits re-reading it.
  const gate = useTutorialGate();

  const analyze = async (input) => {
    if (gate.block()) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      /**
       * ⚠️ A re-analysis forces a fresh speed read. The speed cache holds a reading for 24 hours,
       * so re-running a page the owner just fixed would show the number from before the fix.
       *
       * A first look at a URL still uses the cache: there is nothing to compare against yet, and a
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
    <div className="flex flex-col h-full overflow-hidden px-5 py-4">
      <div className="mb-4 shrink-0">
        {activeId ? (
          /**
           * The identity block sits above the scroll area, so which page this is about survives
           * scrolling to the bottom of a long list of findings.
           */
          <>
            {/* ⚠️ NOT SHOWN ON A FOCUSED READ. Arriving from a campaign's report to see why
                that page is losing visitors, the only route onward was "Analyze another page",
                which turns a finding about this campaign into a tool for a different one. */}
            {!only && (
              <Button variant="subtle" size="xs" icon={ArrowLeftIcon} onClick={() => select(null)} className="-ml-2.5">
                Analyze another page
              </Button>
            )}
            {/* The constant label paints before the fetch, reserving the address line so the
                report does not jump when it loads. */}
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
               * The address is both the heading and the link. "See the page" sits on this row, not
               * the back-link row, so it stays clear of the panel's close button.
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
                  <Button
                    variant="outline"
                    size="xs"
                    icon={ArrowsPointingOutIcon}
                    onClick={() => setDrawer(true)}
                    className="shrink-0"
                  >
                    See the page
                  </Button>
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
           * One max-w-xl column owns both edges and every block fills it. Only the heading is
           * centred.
           */
          // Sits above centre, so a tall panel does not push the form low on the screen.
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
                  <Button variant="subtle" size="xs" onClick={cancel}>
                    Cancel
                  </Button>
                </div>
              ) : (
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
 * ⚠️ Compared loosely on purpose. History stores the normalized url while the box holds what was
 * typed, so an exact match would miss "blot.dev" against "https://blot.dev". A false match costs one
 * extra PageSpeed run, and a miss shows a stale number as fresh.
 */
function sameUrl(a, b) {
  const bare = (u) => String(u || "").trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  return !!bare(a) && bare(a) === bare(b);
}
