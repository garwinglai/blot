"use client";

import { useRef } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import ReportBody from "./ReportBody";
import ReportFunnel from "./ReportFunnel";
import ReportMoney from "./ReportMoney";
import ReportTrend from "./ReportTrend";
import ReportSignals from "./ReportSignals";
import PriorKnowledge from "../PriorKnowledge";
import ReportMoves from "./ReportMoves";
import ReportAlerts from "./ReportAlerts";
import ReportLandingPage from "./ReportLandingPage";
import { ReportEmpty, AnalysisThinker, AnalysisWriting } from "./ReportStates";
import ReanalyzeCooldownModal from "./ReanalyzeCooldownModal";
import { useStreamAutoScroll } from "./useStreamAutoScroll";
import { formatDateTime } from "@/lib/utils/dateFormat";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const VERDICT = {
  healthy: { label: "On track", dot: "bg-sage", text: "text-sage-deep", tip: "Working and efficient. No action needed right now." },
  watch: { label: "Watching", dot: "bg-amber", text: "text-amber-deep", tip: "Fine for now, but something is drifting or concentrated. Worth keeping an eye on." },
  warning: { label: "Needs attention", dot: "bg-apricot", text: "text-apricot", tip: "A real problem is dragging performance. Act on it soon." },
  critical: { label: "Action needed", dot: "bg-apricot", text: "text-apricot-deep", tip: "Hard failure. Losing money, or Meta stopped or rejected delivery." },
  unknown: { label: "Still reading", dot: "bg-slate", text: "text-slate", tip: "Not enough data yet, or the analysis didn't finish. Try Reanalyze." },
};

// Catch the money: bold dollar / percent / multiple figures in the headline so the eye
// lands on the number that drives the verdict. The body handles its own emphasis (markdown).
const NUM_SPLIT = /(\$[\d,]+(?:\.\d+)?|\d+(?:\.\d+)?%|\d+(?:\.\d+)?x)/g;
const isNum = (s) => /^(?:\$[\d,]+(?:\.\d+)?|\d+(?:\.\d+)?%|\d+(?:\.\d+)?x)$/.test(s);
function withHighlights(text) {
  if (!text) return text;
  return text.split(NUM_SPLIT).map((part, i) => (isNum(part) ? <strong key={i} className="font-medium text-ink">{part}</strong> : part));
}

// The read comes from the live stream while analyzing, or persisted health afterward.
// `visuals.creatives` lets the body's ```creative fences resolve a ref → image.
function deriveView({ health, stream }) {
  if (stream) {
    // No landing pages while streaming: they are stamped on the health row when the run finishes,
    // and a button that opens a read the analysis has not stored yet opens nothing.
    // ⚠️ NO FACTS WHILE STREAMING, SO THE DRAWN BLOCKS HOLD BACK. The fact sheet is stamped on
    // the health row when the run finishes, and the tab reloads the persisted view straight
    // after, so they appear a moment later rather than half-drawn from a partial stream.
    return { compositeHealth: stream.composite_health, headline: stream.headline, body: stream.body, visuals: stream.visuals || null, priorLearnings: stream.prior_learnings || null, landingPages: [], facts: null };
  }
  const s = health?.signals || {};
  const econ = s.break_even || {};
  return {
    compositeHealth: health?.compositeHealth,
    headline: econ.headline,
    body: econ.body,
    visuals: {
      creatives: (s.creative?.ads || []).filter((a) => a.ref && a.image_url).map((a) => ({ ref: a.ref, name: a.name, urls: [a.image_url] })),
    },
    // The pages this run read, each carrying the stored audit its button opens. Stored on
    // break_even alongside the written read.
    landingPages: econ.landing_pages || [],
    // The exact fact sheet the analysis reasoned from, persisted beside its written read. The
    // drawn blocks render from THIS rather than from anything recomputed, so a table and the
    // paragraph beside it can never disagree about a number.
    facts: econ.fact_sheet || null,
  };
}

/**
 * Report tab — ONE column: what to do next, then the read.
 *
 * ⚠️ IT WAS TWO COLUMNS AND THE SIDEBAR WAS A FIXED 300px, which is most of a narrow panel.
 * At a 760px panel the read got 436px, too little for the funnel table and the money bars
 * the report is built on, and the charts were the first thing to suffer. The stacked case
 * already did the right thing — it floated the moves to the top, with a note saying actions
 * are what the owner wants first on a small panel — so this makes the considered case the
 * only case and drops the leftover.
 *
 * Operational criticals stay with the analysis since they invalidate the read; platform CTAs
 * (link product) live in the moves block as an action.
 */
export default function ReportTab({ campaignId, health, analyzedAt = null, readLoading = false, historicalAt = null, onBackToLatest, diagnoses = [], actions = [], dismissed = [], ledger = [], ledgerDismissed = [], completed = [], ledgerCompleted = [], refreshing = false, onRefresh, onLinkProduct, report }) {
  const { running, error, stream, cooldown = null, dismissCooldown = () => {} } = report;

  // Follow the analysis to the bottom as it streams — scrolls col 1's own container
  // (yields when the user scrolls up). Col 2 scrolls independently.
  const analysisRef = useRef(null);
  useStreamAutoScroll(analysisRef, running, stream?.body);

  function handlePlatformCta(cta) {
    if (cta?.type === "link_product") onLinkProduct?.();
    // A tech fix (a pixel recording the wrong thing) is not a button we can press for
    // the owner — it lives in THEIR Events Manager. So hand them to Blot with the
    // question already typed. useChatOrchestration listens for `blot:chat-prefill`.
    if (cta?.type === "ask_blot" && cta.prompt) {
      window.dispatchEvent(new CustomEvent("blot:chat-prefill", { detail: { text: cta.prompt } }));
    }
  }

  if (!health && !running && !readLoading) return <ReportEmpty error={error} />;

  const streaming = running && stream;
  const hasStreamRead = streaming && (stream.headline || stream.body);

  const view = deriveView({ health, stream });

  // Operational criticals (pixel/delivery broken) stay with the analysis — they invalidate
  // the read, they are not "moves". Platform CTAs (link product) go into the moves sidebar.
  // The account spend-cap-reached check is the one operational block Blot can fix itself, so
  // it leaves the col-1 alerts and becomes a dedicated, clickable action card in the moves column.
  const accountCap = streaming ? null : diagnoses.find((d) => d.signal_data?.key === "account_spend_cap_reached") || null;
  // A platform finding carries its own action card in the moves column, so it must not
  // also render here — one problem, one card, wherever its button is.
  const isAlert = (d) => (d.severity === "critical" || d.signal_data?.operational) && !d.signal_data?.platform_cta;
  const alerts = streaming ? [] : diagnoses.filter(isAlert).filter((d) => d.signal_data?.key !== "account_spend_cap_reached");
  const platformFindings = streaming ? [] : diagnoses.filter((d) => d.signal_data?.platform_cta);
  const recs = streaming ? [] : actions || [];
  // The ledger (checks, questions, manual tasks). Open
  // items are live moves; recently-resolved ones show as complete (green check); dismissed
  // ones live in the collapsed Dismissed section.
  const ledgerItems = streaming ? [] : ledger || [];
  const ledgerDismissedItems = streaming ? [] : ledgerDismissed || [];
  const completedItems = streaming ? [] : completed || [];
  const ledgerCompletedItems = streaming ? [] : ledgerCompleted || [];
  const nothingToShow = !view.body && !recs.length && !ledgerItems.length && !platformFindings.length && !alerts.length && !accountCap;

  return (
    <div className="pt-5 @min-[760px]:flex @min-[760px]:h-full @min-[760px]:flex-col">
      {/* One scroller for the whole tab. Wide, it owns the scroll so the panel chrome stays
          put; narrow, the page scrolls as before. `analysisRef` rides it, which also fixes
          the streamed read's auto-follow on a narrow panel — it used to bind to an element
          that only became a scroll container above 760px. */}
      <div ref={analysisRef} className="min-w-0 @min-[760px]:min-h-0 @min-[760px]:flex-1 @min-[760px]:overflow-y-auto @min-[760px]:pb-16">
        <ReportMoves
          streaming={!!streaming}
          refreshing={refreshing}
          accountCap={accountCap}
          platform={platformFindings}
          executable={recs}
          ledger={ledgerItems}
          dismissed={streaming ? [] : dismissed}
          ledgerDismissed={ledgerDismissedItems}
          completed={completedItems}
          ledgerCompleted={ledgerCompletedItems}
          analyzedAt={analyzedAt}
          campaignId={campaignId}
          onRefresh={onRefresh}
          onPlatformCta={handlePlatformCta}
        />

        <div className="mt-8 min-w-0">
          {historicalAt && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-slate/12 bg-slate/[0.03] px-3 py-2">
              <span className="text-[12px] text-slate">Viewing your analysis from {formatDateTime(historicalAt)}</span>
              <button type="button" onClick={onBackToLatest} className="shrink-0 text-[12px] font-medium text-plum transition-colors hover:text-plum/80">
                Back to latest
              </button>
            </div>
          )}
          <h2 className="text-[18px] font-semibold text-ink tracking-tight">Blot&apos;s report</h2>

          {readLoading ? (
            <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading analysis">
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate/10" />
              <div className="h-3 w-full animate-pulse rounded bg-slate/10" />
              <div className="h-3 w-5/6 animate-pulse rounded bg-slate/10" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-slate/10" />
            </div>
          ) : (
            <>
              {view.headline && <p className="text-[14px] text-ink leading-relaxed mt-3">{withHighlights(view.headline)}</p>}

              {streaming && !hasStreamRead ? (
                <div className="mt-6">
                  <AnalysisThinker />
                </div>
              ) : (
                <div className="mt-7">
                  {alerts.length > 0 && (
                    <div className="mb-6">
                      <ReportAlerts alerts={alerts} />
                    </div>
                  )}
                  {/* ⚠️ Above the read. It renders only while streaming, from the `context` event
                      that lands before the first word. Below the read, auto-scroll pins its bottom
                      and pushes the newest line and the caret above the fold. */}
                  {view.priorLearnings && (
                    <div className="mb-6">
                      <PriorKnowledge priors={view.priorLearnings} />
                    </div>
                  )}
                  {/* Drawn from the facts, above the written read: the numbers first, then what
                      Blot makes of them. */}
                  <ReportMoney facts={view.facts} />
                  <ReportTrend facts={view.facts} />
                  <ReportFunnel facts={view.facts} />
                  <ReportSignals facts={view.facts} />
                  <ReportBody body={view.body} visuals={view.visuals} />
                  {/* Under the text, so it travels down with it and always marks the frontier.
                      The auto-scroll keeps it in view unless the owner has scrolled up to read
                      something — and then it is where they left it, still saying more is coming. */}
                  {hasStreamRead && <AnalysisWriting />}
                  <ReportLandingPage pages={view.landingPages} />
                  {nothingToShow && <p className="text-[13px] text-ink/70">Running as expected. Nothing to flag right now.</p>}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {error && <p className="text-[12px] text-apricot mt-4">{error}</p>}

      <ReanalyzeCooldownModal
        open={!!cooldown}
        secondsLeft={cooldown?.secondsLeft || 0}
        onClose={dismissCooldown}
      />
    </div>
  );
}
