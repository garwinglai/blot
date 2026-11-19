"use client";

import ReactMarkdown from "react-markdown";
import { ArrowRightIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * One finding: a colored dot and tag for how much it matters, the point, and its why on open.
 * Color means one thing on this page: apricot a problem, amber watch, sage good, grey a note.
 */
const SEVERITY = {
  problem: { dot: "bg-apricot", tag: "text-apricot-deep" },
  watch: { dot: "bg-amber", tag: "text-amber-deep" },
  good: { dot: "bg-sage", tag: "text-sage-deep" },
  note: { dot: "bg-slate/40", tag: "text-slate" },
};

// ⚠️ ONE GRID FOR THE ROW AND ITS WHY: dot, tag, point, chevron. The why sits in the point's
// column, so it lines up by construction. A hand-summed indent was off by half a rem twice.
const GRID = "grid grid-cols-[0.5rem_4.5rem_minmax(0,1fr)_1rem] gap-x-3 px-4";

// The why is short prose. Bold is the only markup it should carry, so only that is styled.
const MD = {
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
};

export default function FindingRow({ finding, first, open, onToggle, creatives = [], pageAuditId = null }) {
  const { openPanel } = useWorkspace();
  const s = SEVERITY[finding.severity] || SEVERITY.note;
  const ads = finding.adRefs.map((ref) => (creatives || []).find((c) => c.ref === ref)).filter((c) => c?.urls?.length);

  return (
    <div className={first ? "" : "border-t border-silver/50"}>
      <button
        type="button"
        onClick={onToggle || undefined}
        disabled={!onToggle}
        aria-expanded={open}
        className={`${GRID} w-full items-center py-3.5 text-left outline-none transition-colors enabled:hover:bg-slate/[0.03] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-plum/30 disabled:cursor-default`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} aria-hidden="true" />
        <span className={`text-[11px] font-semibold uppercase tracking-[0.06em] ${s.tag}`}>{finding.topic}</span>
        <span className="min-w-0 text-[13.5px] font-medium leading-snug text-ink">{finding.point}</span>
        {onToggle && (
          <ChevronDownIcon className={`h-4 w-4 shrink-0 text-slate transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        )}
      </button>
      {open && (finding.detail || ads.length > 0 || pageAuditId) && (
        <div className={`${GRID} pb-4`}>
          <div className="col-span-4 flex flex-col gap-3 text-[13px] leading-relaxed text-ink/80 @min-[520px]:col-span-1 @min-[520px]:col-start-3">
          {finding.detail && <ReactMarkdown components={MD}>{finding.detail}</ReactMarkdown>}
          {ads.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {ads.map((c) => (
                <figure key={c.ref} className="flex flex-col gap-1">
                  <img src={c.urls[0]} alt={c.name || "ad creative"} className="h-24 w-24 rounded-lg object-cover ring-1 ring-slate/15" loading="lazy" />
                  {c.name && <figcaption className="max-w-24 truncate text-[11px] text-slate">{c.name}</figcaption>}
                </figure>
              ))}
            </div>
          )}
          {pageAuditId && (
            <button
              type="button"
              onClick={() => openPanel("landing", { auditId: pageAuditId, auditOnly: true })}
              className="inline-flex items-center gap-1 self-start text-[12.5px] font-medium text-plum transition-colors hover:text-plum/80"
            >
              Open the page read
              <ArrowRightIcon className="h-3 w-3" />
            </button>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
