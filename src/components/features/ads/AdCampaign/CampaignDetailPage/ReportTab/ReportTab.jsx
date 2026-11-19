"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import ReportFullRead from "./ReportFullRead";
import ReportFunnel from "./ReportFunnel";
import ReportMoney from "./ReportMoney";
import ReportTrend from "./ReportTrend";
import ReportSignals from "./ReportSignals";
import PriorKnowledge from "../PriorKnowledge";
import MorningCheckNote from "./MorningCheckNote";
import ReportAlerts from "./ReportAlerts";
import ReportLandingPage from "./ReportLandingPage";
import ReportFindings from "./ReportFindings";
import { readFindings } from "@/lib/ads/report/readFindings";
import ReportSection from "./ReportSection";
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
  return text.split(NUM_SPLIT).map((part, i) => (isNum(part) ? <strong key={i} className="font-bold text-ink">{part}</strong> : part));
}

// The read comes from the live stream while analyzing, or persisted health afterward.
// `visuals.creatives` lets the body's ```creative fences resolve a ref → image.
function deriveView({ health, stream }) {
  if (stream) {
    // No landing pages while streaming: they are stamped on the health row when the run finishes,
    // and a button that opens a read the analysis has not stored yet opens nothing.
    // The drawn blocks render from the `facts` event once the read starts printing (they are held
    // back during the checklist, see ReportTab). It is the same sheet the run persists, so the
    // numbers do not shift when the tab reloads the stored view after.
    return { compositeHealth: stream.composite_health, headline: stream.headline, body: stream.body, visuals: stream.visuals || null, priorLearnings: stream.prior_learnings || null, landingPages: [], facts: stream.facts || null };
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
 * How the campaign is doing, and when Blot last looked.
 *
 * ⚠️ THE TOOLTIP EARNS ITS PLACE HERE AND ALMOST NOWHERE ELSE. "Watching" is a word, not a
 * verdict, and the one line behind it is what makes it one. The label stays short because it
 * rides beside a sentence that says the same thing in full.
 */
function ReportVerdict({ grade, analyzedAt }) {
  const v = VERDICT[grade] || VERDICT.unknown;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Tooltip label={v.tip}>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate/20 bg-paper px-2.5 py-1">
          <span className={`h-1.5 w-1.5 rounded-full ${v.dot}`} aria-hidden="true" />
          <span className={`text-[11.5px] font-semibold ${v.text}`}>{v.label}</span>
          <InformationCircleIcon className="h-3.5 w-3.5 text-slate" aria-hidden="true" />
        </span>
      </Tooltip>
      {analyzedAt && <span className="text-[12px] text-slate">Read {formatDateTime(analyzedAt)}</span>}
    </div>
  );
}

/**
 * Report tab — ONE column: the verdict, then the read. What to do next lives in the moves
 * drawer under every tab (MovesDrawer), so it is there wherever the owner acts on it.
 *
 * ⚠️ IT WAS TWO COLUMNS AND THE SIDEBAR WAS A FIXED 300px, which is most of a narrow panel.
 * At a 760px panel the read got 436px, too little for the funnel table and the money bars
 * the report is built on, and the charts were the first thing to suffer. The stacked case
 * already did the right thing — it floated the moves to the top, with a note saying actions
 * are what the owner wants first on a small panel — so this makes the considered case the
 * only case and drops the leftover.
 *
 * Operational criticals stay with the analysis since they invalidate the read; platform CTAs
 * (link product) live in the drawer as an action. `moveData` is that split (reportMoveData).
 */
// What the report shows from the click until the stream opens: a run with nothing in it yet.
const STARTING_STREAM = { headline: null, body: "", composite_health: null, visuals: null, facts: null, step: null };

export default function ReportTab({ scrollRef, health, analyzedAt = null, readLoading = false, historicalAt = null, onBackToLatest, moveData, report, starting = false }) {
  const { running, error, cooldown = null, dismissCooldown = () => {} } = report;
  /**
   * ⚠️ THE LOADING STATE STARTS ON THE CLICK, NOT WHEN THE STREAM OPENS. The billing gates run
   * first, and through them the old report sat unchanged under a button reading "Analyzing...".
   * `starting` covers that gap; if a gate stops the run, it clears and the report comes back.
   */
  const stream = report.stream || (starting ? STARTING_STREAM : null);
  const live = running || starting;

  // Follow the analysis to the bottom as it streams, yielding the moment the user scrolls up.
  // The panel owns the scroll container, so the follow works at every width.
  useStreamAutoScroll(scrollRef, running, stream?.body);

  if (!health && !live && !readLoading) return <ReportEmpty error={error} />;

  const streaming = live && stream;
  const hasStreamRead = streaming && (stream.headline || stream.body);
  // Until the read starts printing, the checklist stands alone: no numbers, no old verdict.
  // The owner's call (2026-10-28): the report prints out whole once Blot has done its reading.
  const waiting = streaming && !hasStreamRead;

  const view = deriveView({ health, stream });

  const alerts = moveData?.alerts || [];
  const nothingToShow = !view.body && !moveData?.liveCount && !alerts.length;

  return (
    // ⚠️ NO SCROLLER OF ITS OWN — THE PANEL'S IS THE ONLY ONE. This tab used to open a second
    // overflow container at ≥760px, from back when it was two columns that had to scroll
    // independently. One column later that scroller only did damage: it began BELOW the tabs, so
    // the first heading was guillotined inside a band of bare paper (the streamed read pins
    // itself to the bottom while analyzing, so "Blot's advice" arrived already half-cut), and the
    // sticky header's scroll shadow — wired to the panel's scroller, which this tab held at
    // overflow-hidden — could never fire. Riding the panel's scroller puts the clip line flush
    // under the tabs where the shadow is, and is also what makes the streamed read's auto-follow
    // work at every width instead of only above 760px.
    <div className="min-w-0 pt-5 pb-16">
      {/*
        ⚠️ THE VERDICT AND THE DATE LEAD THE PAGE, and they were not rendering at all. VERDICT
        below has sat in this file unused since the pill was taken out, so the report opened on
        a board of actions with nothing saying how the campaign is doing or when it was last
        read. One glance should answer both before anything else.
      */}
      {/*
        ⚠️ THE READ'S OPENING LINE IS THE VERDICT IN A SENTENCE, so it is the biggest type on the
        page, under its own "Quick summary" title with the grade and date riding the title's edge.
        At 17.5px medium it sat too close to the body to scan, and the page had no title at all.
      */}
      {!readLoading && view.headline ? (
        <ReportSection first title="Quick summary" aside={<ReportVerdict grade={view.compositeHealth} analyzedAt={analyzedAt} />}>
          <p className="max-w-[58ch] text-[20px] font-semibold leading-[1.4] tracking-tight text-ink">
            {withHighlights(view.headline)}
          </p>
        </ReportSection>
      ) : (
        !readLoading && <ReportVerdict grade={view.compositeHealth} analyzedAt={analyzedAt} />
      )}
      {/* A quiet morning writes no new read, so today's check rides above the read it checked. */}
      {!readLoading && !streaming && !historicalAt && <MorningCheckNote checks={health?.morningChecks} />}

      <div className="mt-2 min-w-0">
        {historicalAt && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-slate/12 bg-slate/[0.03] px-3 py-2">
            <span className="text-[12px] text-slate">Viewing your analysis from {formatDateTime(historicalAt)}</span>
            <button type="button" onClick={onBackToLatest} className="shrink-0 text-[12px] font-medium text-plum transition-colors hover:text-plum/80">
              Back to latest
            </button>
          </div>
        )}
        {readLoading ? (
          <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading analysis">
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate/10" />
            <div className="h-3 w-full animate-pulse rounded bg-slate/10" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-slate/10" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-slate/10" />
          </div>
        ) : (
          <>
            {waiting ? (
              <div className="mt-6">
                <AnalysisThinker step={stream.step} freshPages={!!stream.refreshPages} />
              </div>
            ) : (
              <div>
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
                {/*
                  ⚠️ FINDINGS, OR THE OLD ESSAY. Reads written since 2026-11-18 are three to five
                  findings, drawn as rows, with the page as one of them. Older reads are a six-section
                  essay that readFindings declines, so they keep the page section and the folded read
                  they were written for.
                */}
                {readFindings(view.body) ? (
                  <ReportFindings body={view.body} visuals={view.visuals} landingPages={view.landingPages} streaming={!!streaming} />
                ) : (
                  <>
                    <ReportLandingPage pages={view.landingPages} />
                    <ReportFullRead body={view.body} visuals={view.visuals} streaming={!!streaming} />
                  </>
                )}
                {/* Under the text, so it travels down with it and always marks the frontier.
                    The auto-scroll keeps it in view unless the owner has scrolled up to read
                    something — and then it is where they left it, still saying more is coming. */}
                {hasStreamRead && <AnalysisWriting />}
                {nothingToShow && !streaming && <p className="text-[13px] text-ink/70">Running as expected. Nothing to flag right now.</p>}
              </div>
            )}
          </>
        )}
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
