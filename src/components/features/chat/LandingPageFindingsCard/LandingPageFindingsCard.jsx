"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import LandingPagePreview from "@/components/features/ads/LandingPagePreview";

/**
 * What Blot found on the destination page, on the plan card, right where the owner just built
 * the campaign. Click it and the page opens with every finding marked on the section it's about.
 *
 * This is the moment the findings are worth most: nothing has been spent, the owner is still in
 * the conversation, and the fixes are free. Making them navigate to the Review step to see the
 * same thing loses most of that. The Review step keeps its own copy for when they come back.
 *
 * Renders only when there is something to act on. A page that checked out clean is reported in
 * one line of Blot's reply and does not need a card.
 */
export default function LandingPageFindingsCard({ planId, check }) {
  const [open, setOpen] = useState(false);
  const findings = check?.findings || [];
  if (!planId || check?.status !== "issues" || !findings.length) return null;

  const worst = findings.some((f) => f.severity === "critical");

  return (
    <div className="mt-3 rounded-xl border border-ink/10 bg-coal/[0.02] p-3">
      <p className="text-[13px] font-semibold text-ink">
        {findings.length} thing{findings.length === 1 ? "" : "s"} to fix on your landing page
      </p>
      <p className="mt-0.5 text-[12px] leading-relaxed text-slate">
        {worst
          ? "One of these would stop this campaign working. None of them block the launch, so it's your call."
          : "None of these block your launch. They're what Blot would sort out first."}
      </p>

      <ul className="mt-2 space-y-1.5">
        {findings.map((f, i) => (
          <li key={i} className="flex gap-2 text-[12px] leading-snug text-slate">
            <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-slate/40" />
            <span>{f.issue}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2.5 inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
      >
        See them on the page
        <ArrowRightIcon className="h-3.5 w-3.5" />
      </button>

      <LandingPagePreview
        isOpen={open}
        onClose={() => setOpen(false)}
        source={{
          request: { planId },
          title: `${findings.length} thing${findings.length === 1 ? "" : "s"} to fix before you launch`,
          detail: "Marked on the page below. You make the changes — Blot can't edit your page.",
          url: check.url,
          findings: findings.map((f) => ({ label: f.fix, section: f.section })),
        }}
      />
    </div>
  );
}
