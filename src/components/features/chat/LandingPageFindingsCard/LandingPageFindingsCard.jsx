"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import LandingPagePreview from "@/components/features/ads/LandingPagePreview";
import { presentCheck } from "./checkPresentation";

/**
 * What Blot found on the destination page, on the plan card, right where the owner just built
 * the campaign. Click it and the page opens with every finding marked on the section it's about.
 *
 * This is the moment the findings are worth most: nothing has been spent, the owner is still in
 * the conversation, and the fixes are free. Making them navigate to the Review step to see the
 * same thing loses most of that. The Review step keeps its own copy for when they come back.
 *
 * Renders for EVERY outcome, not only the bad ones. A clean page is the result the owner most
 * wants to hear and the only one that used to leave no trace, which made "your page is good" and
 * "nobody looked at your page" identical from the outside. The copy per outcome lives in
 * checkPresentation.
 */
export default function LandingPageFindingsCard({ planId, check }) {
  const [open, setOpen] = useState(false);
  const view = presentCheck(check);
  if (!planId || !view) return null;

  return (
    <div className="mt-3 rounded-xl border border-ink/10 bg-coal/[0.02] p-3">
      <p className="text-[13px] font-semibold text-ink">{view.title}</p>
      <p className="mt-0.5 text-[12px] leading-relaxed text-slate">{view.note}</p>

      {view.findings.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {view.findings.map((f, i) => (
            <li key={i} className="flex gap-2 text-[12px] leading-snug text-slate">
              <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-slate/40" />
              <span>{f.issue}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Only offered when Blot actually loaded the page. Opening a viewer onto a page that never
          responded would just fail again in front of the owner. */}
      {view.canOpen && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2.5 inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
        >
          {view.findings.length ? "See them on your page" : "See your page"}
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </button>
      )}

      {view.canOpen && (
        <LandingPagePreview
          isOpen={open}
          onClose={() => setOpen(false)}
          source={{
            request: { planId },
            title: view.modalTitle,
            detail: view.modalDetail,
            url: check.url,
            findings: view.findings.map((f) => ({ issue: f.issue, label: f.fix, viewport: f.viewport, section: f.section })),
          }}
        />
      )}
    </div>
  );
}
