import { ExclamationTriangleIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { PanelHeader, ApprovalFooter } from "./PanelChrome";

// The verdict strings are the ones the real panel uses (see
// LandingPanel/auditPresentation.js — `fix_first` reads "Fix these first"), so a
// reader who signs up meets the same words. Copy that only exists on the landing
// page is copy that will be wrong within a month.
//
// ⚠️ No score. The real audit deliberately has no 0-100 number, since it would
// be invented weights wearing the clothes of a measurement, and putting one
// here would advertise a feature the product refuses to build.
const FINDINGS = [
  {
    tone: "bad",
    severity: "Critical",
    title: "Price is below two scrolls",
    why: "A cold click has to hunt for what it costs. Most leave before they find it.",
  },
  {
    tone: "warn",
    severity: "Worth fixing",
    title: "4.1s to load on a phone",
    why: "Google measured this. Every second past 3 costs you about a fifth of the clicks.",
  },
  {
    tone: "warn",
    severity: "Worth fixing",
    title: "No reviews above the fold",
    why: "Nothing on the first screen says anyone else has bought this.",
  },
];

const WORKING = "Clear headline, one call to action, checkout in two taps.";

const ACCENTS = {
  bad: "bg-apricot/20 text-apricot-deep",
  warn: "bg-amber/15 text-amber-deep",
};

export default function PageAuditPanel() {
  return (
    <div className="flex h-full flex-col">
      <PanelHeader title="Page audit" meta="yourstore.com" />

      {/* The verdict, alone in its own band. It is the one thing an owner reads
          if they read nothing else, so it does not share a row with a finding. */}
      <div className="shrink-0 border-b border-slate/10 px-3 py-2.5 md:px-4 md:py-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-deep" />
          <p className="text-[13px] font-semibold text-ink">Fix these first</p>
        </div>
        <p className="mt-1 text-[11px] leading-snug text-slate">
          This page can work, but the items below are costing you conversions.
        </p>
      </div>

      <div className="flex-1 space-y-1 overflow-hidden px-3 py-2 md:space-y-1.5 md:px-4 md:py-3">
        {FINDINGS.map(({ tone, severity, title, why }) => (
          <div key={title} className="flex items-start gap-2 rounded-lg bg-ink/[0.02] px-2 py-1.5 md:gap-2.5 md:px-2.5 md:py-2">
            <span className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full ${ACCENTS[tone]}`}>
              <ExclamationTriangleIcon className="h-3 w-3" />
            </span>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <p className="truncate text-[11px] font-semibold leading-tight text-ink md:text-[12px]">{title}</p>
                <span className="shrink-0 text-[9px] uppercase tracking-wide text-slate">{severity}</span>
              </div>
              <p className="mt-0.5 text-[10px] leading-snug text-slate md:text-[11px]">{why}</p>
            </div>
          </div>
        ))}

        {/* What is already working, in the same list. An audit that only ever
            returns problems reads as a machine looking for them. */}
        <div className="flex items-start gap-2 px-2 pt-1 md:gap-2.5 md:px-2.5">
          <CheckCircleIcon className="mt-px h-4 w-4 shrink-0 text-sage-deep" />
          <p className="text-[10px] leading-snug text-slate md:text-[11px]">{WORKING}</p>
        </div>
      </div>

      <ApprovalFooter approveLabel="Fix with Blot" denyLabel="Export list" />
    </div>
  );
}
