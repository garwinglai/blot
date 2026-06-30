"use client";

import { useRef } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import ReportBody from "./ReportBody";
import ReportMoves from "./ReportMoves";
import ReportAlerts from "./ReportAlerts";
import TodaySoFar from "./TodaySoFar";
import { ReportEmpty, AnalysisThinker } from "./ReportStates";
import { useStreamAutoScroll } from "./useStreamAutoScroll";

const VERDICT = {
  healthy: { label: "On track", dot: "bg-emerald-500", text: "text-emerald-600", tip: "Working and efficient. No action needed right now." },
  watch: { label: "Watching", dot: "bg-amber-400", text: "text-amber-600", tip: "Fine for now, but something is drifting or concentrated. Worth keeping an eye on." },
  warning: { label: "Needs attention", dot: "bg-apricot", text: "text-apricot", tip: "A real problem is dragging performance. Act on it soon." },
  critical: { label: "Action needed", dot: "bg-red-500", text: "text-red-600", tip: "Hard failure. Losing money, or Meta stopped or rejected delivery." },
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
    return { compositeHealth: stream.composite_health, headline: stream.headline, body: stream.body, visuals: stream.visuals || null, advisories: [] };
  }
  const s = health?.signals || {};
  const econ = s.break_even || {};
  return {
    compositeHealth: health?.compositeHealth,
    headline: econ.headline,
    body: econ.body,
    advisories: econ.advisories || [],
    visuals: {
      creatives: (s.creative?.ads || []).filter((a) => a.ref && a.image_url).map((a) => ({ ref: a.ref, name: a.name, urls: [a.image_url] })),
    },
  };
}

/**
 * Report tab — two columns that scroll independently on desktop: the analysis (col 1, the
 * read, verdict on top) and the recommended moves (col 2, a narrower sidebar of compact action
 * cards). Each column owns its own vertical scroll so the owner can move through one without
 * disturbing the other. Operational criticals stay with the analysis since they invalidate the
 * read; platform CTAs (link product) live in the moves sidebar as an action.
 */
export default function ReportTab({ campaignId, health, diagnoses = [], actions = [], dismissed = [], onRefresh, onLinkProduct, report }) {
  const { running, error, stream } = report;

  // Follow the analysis to the bottom as it streams — scrolls col 1's own container
  // (yields when the user scrolls up). Col 2 scrolls independently.
  const analysisRef = useRef(null);
  useStreamAutoScroll(analysisRef, running, stream?.body);

  function handlePlatformCta(cta) {
    if (cta?.type === "link_product") onLinkProduct?.();
  }

  if (!health && !running) return <ReportEmpty error={error} />;

  const streaming = running && stream;
  const hasStreamRead = streaming && (stream.headline || stream.body);

  const view = deriveView({ health, stream });
  const verdict = VERDICT[view.compositeHealth] || VERDICT.unknown;

  // Operational criticals (pixel/delivery broken) stay with the analysis — they invalidate
  // the read, they are not "moves". Platform CTAs (link product) go into the moves sidebar.
  // The account spend-cap-reached check is the one operational block Blot can fix itself, so
  // it leaves the col-1 alerts and becomes a dedicated, clickable action card in the moves column.
  const accountCap = streaming ? null : diagnoses.find((d) => d.signal_data?.key === "account_spend_cap_reached") || null;
  const isAlert = (d) => d.severity === "critical" || d.signal_data?.operational;
  const alerts = streaming ? [] : diagnoses.filter(isAlert).filter((d) => d.signal_data?.key !== "account_spend_cap_reached");
  const platformFindings = streaming ? [] : diagnoses.filter((d) => d.signal_data?.platform_cta);
  const recs = streaming ? [] : actions || [];
  const advisories = streaming ? [] : view.advisories || [];
  const nothingToShow = !view.body && !recs.length && !advisories.length && !platformFindings.length && !alerts.length && !accountCap;

  return (
    <div className="pt-5 lg:flex lg:h-full lg:flex-col">
      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6">
        {/* Col 1 — verdict + analysis, scrolls independently */}
        <div ref={analysisRef} className="min-w-0 lg:h-full lg:overflow-y-auto lg:pb-16 lg:pr-4">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[18px] font-semibold text-ink tracking-tight">Blot&apos;s read</h2>
            <Tooltip label={verdict.tip} className="shrink-0 cursor-help items-center gap-1.5 mt-1">
              <span className={`w-2 h-2 rounded-full ${verdict.dot}`} aria-hidden="true" />
              <span className={`text-[12px] font-medium ${verdict.text}`}>{verdict.label}</span>
              <InformationCircleIcon className="w-3.5 h-3.5 text-slate" aria-hidden="true" />
            </Tooltip>
          </div>

          {view.headline && <p className="text-[14px] text-ink leading-relaxed mt-3">{withHighlights(view.headline)}</p>}

          {streaming && !hasStreamRead ? (
            <div className="mt-6">
              <AnalysisThinker />
            </div>
          ) : (
            <div className="mt-7">
              {!streaming && (
                <div className="mb-9">
                  <TodaySoFar trajectory={health?.signals?.trajectory} />
                </div>
              )}
              {alerts.length > 0 && (
                <div className="mb-6">
                  <ReportAlerts alerts={alerts} />
                </div>
              )}
              <ReportBody body={view.body} visuals={view.visuals} />
              {nothingToShow && <p className="text-[13px] text-ink/70">Running as expected. Nothing to flag right now.</p>}
            </div>
          )}
        </div>

        {/* Col 2 — the recommended moves, scrolls independently */}
        <aside className="mt-8 pb-16 lg:mt-0 lg:h-full lg:overflow-y-auto lg:pb-16">
          <ReportMoves
            streaming={!!streaming}
            accountCap={accountCap}
            platform={platformFindings}
            executable={recs}
            advisories={advisories}
            dismissed={streaming ? [] : dismissed}
            campaignId={campaignId}
            onRefresh={onRefresh}
            onPlatformCta={handlePlatformCta}
          />
        </aside>
      </div>

      {error && <p className="text-[12px] text-apricot mt-4">{error}</p>}
    </div>
  );
}
