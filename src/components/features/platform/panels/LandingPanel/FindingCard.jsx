"use client";

import { effortLabel } from "./auditPresentation";
import { citedSource } from "@/constants/citedSources";

/**
 * One thing to change. The action is the headline and the issue is the justification under it,
 * because the owner is building a to-do list. Everything shows at once, with no disclosure and no
 * screenshot, so the list reads straight through.
 */
export default function FindingCard({ finding, index }) {
  // ⚠️ Saved audits without `action` can still be in the history, so fall back to `issue` rather
  // than render a headless row.
  const headline = finding.action || finding.issue;
  const detail = finding.action ? finding.issue : null;
  const source = citedSource(finding.source_key);

  return (
    <li className="flex gap-2.5">
      {/* The number is drawn, not a list marker. A native marker cannot be pinned to the top of a
        multi-line row, so the <ol> keeps the semantics and the digit is laid out here. */}
      <span className="shrink-0 w-3.5 pt-px text-right text-[13px] text-slate tabular-nums">
        {index}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium text-ink leading-snug">{headline}</p>
        {detail && <p className="mt-1 text-[13.5px] text-slate leading-snug">{detail}</p>}

        {finding.fix && (
          <p className="mt-1.5 text-[13.5px] text-ink/85 leading-relaxed">
            {/* The model's effort grade for the fix, so an owner can pick what to do first. */}
            <span className="font-medium text-slate">{effortLabel(finding.effort)}: </span>
            {finding.fix}
          </p>
        )}

        {/* ⚠️ The link is ours, the key is the model's. See constants/citedSources: a URL the model
          typed looks verified until it 404s. */}
        {source && (
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-silver px-2 py-0.5 text-[12px] text-slate hover:text-ink hover:border-slate/40 transition-colors"
          >
            {source.title}
            <span className="text-slate/60">{source.label}</span>
          </a>
        )}
      </div>
    </li>
  );
}
