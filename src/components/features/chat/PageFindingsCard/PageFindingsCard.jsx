"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import LandingPagePreview from "@/components/features/ads/LandingPagePreview";

/**
 * The page Blot just read, under the read itself.
 *
 * Blot's reply already says what's wrong and how to fix it. What it can't do in prose is point:
 * "three screens down, under the brand story" still leaves the owner scrolling their own page
 * hunting for the thing. This opens the page with each fix drawn on the section it belongs to.
 *
 * Deliberately NOT a second copy of the analysis. The findings are already written above in
 * Blot's own words, so the card is a door, not a summary — it carries the one-line verdict and
 * the count, and everything else lives on the page where it can be pointed at.
 *
 * Renders whenever Blot reported on a page, including a page that checked out. "Your page is
 * good" is a result the owner wants, and a card that only ever appears with bad news trains them
 * to read its absence as "not checked".
 */
export default function PageFindingsCard({ pageFindings }) {
  const [open, setOpen] = useState(false);
  if (!pageFindings?.url) return null;

  const findings = pageFindings.findings || [];
  const n = findings.length;
  const host = (() => {
    try {
      return new URL(pageFindings.url).host.replace(/^www\./, "");
    } catch {
      return pageFindings.url;
    }
  })();

  return (
    <div className="mt-3 rounded-xl border border-ink/10 bg-coal/[0.02] p-3">
      <p className="text-[13px] font-semibold text-ink">
        {n ? `${n} recommendation${n === 1 ? "" : "s"} for ${host}` : `${host} checks out`}
      </p>
      {pageFindings.verdict && (
        <p className="mt-0.5 text-[12px] leading-relaxed text-slate">{pageFindings.verdict}</p>
      )}

      {/* Without a pass there's nothing to open — the signature failed or expired. The verdict is
          still worth showing, so the card degrades to a line of text rather than vanishing. */}
      {pageFindings.pass && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2.5 inline-flex items-center gap-1 rounded-md bg-plum px-2.5 py-1 text-[12px] font-medium text-paper transition-colors hover:bg-plum/90"
        >
          {n ? "See them on your page" : "See your page"}
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </button>
      )}

      {pageFindings.pass && (
        <LandingPagePreview
          isOpen={open}
          onClose={() => setOpen(false)}
          source={{
            request: { pass: pageFindings.pass },
            title: n ? `${n} recommendation${n === 1 ? "" : "s"}` : "Your page",
            detail: n
              ? "Click one to jump to it on your page. You make the changes, Blot can't edit your page."
              : "Nothing on it needed changing.",
            url: pageFindings.url,
            findings: findings.map((f) => ({ issue: f.issue, label: f.fix, viewport: f.viewport, section: f.section })),
          }}
        />
      )}
    </div>
  );
}
