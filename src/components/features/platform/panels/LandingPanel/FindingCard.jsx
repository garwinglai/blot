"use client";

import { effortLabel } from "./auditPresentation";
import { citedSource } from "@/constants/citedSources";

/**
 * One thing to change.
 *
 * ⚠️ THE ACTION IS THE HEADLINE, NOT THE PROBLEM. The first version led with `issue` in bold and put
 * `fix` underneath in grey — so the loud half was the complaint and the part the owner came for was
 * the quiet half. Someone reading this is building a to-do list; the row reads as a task, with the
 * justification underneath.
 *
 * ⚠️ NOTHING IS HIDDEN BEHIND A CLICK ANY MORE. What to change, why, and how to do it were split
 * across a collapsed state, so the answer to "what do I actually do" took a click per item and the
 * list could not be read straight through — or handed to someone else to action. There are rarely
 * more than five of these; the whole point is that they are short enough to show.
 *
 * ⚠️ AND NO CROP HERE. The screenshot under each finding was evidence for a claim nobody was
 * disputing, and it pushed the next finding a full screen down — which cost more than it proved
 * once the list was expanded by default. The first screen still gets its pictures, where the
 * phone-versus-desktop difference is the actual finding, and the whole page is a click away.
 */
export default function FindingCard({ finding, index }) {
  // ⚠️ ROWS WRITTEN BEFORE `action` EXISTED ARE STILL IN THE HISTORY, kept for 30 days. Reading
  // `finding.action` straight would render a headless row for every one of them.
  const headline = finding.action || finding.issue;
  const detail = finding.action ? finding.issue : null;
  const source = citedSource(finding.source_key);

  return (
    <li className="flex gap-2.5">
      {/* ⚠️ THE NUMBER IS DRAWN, NOT A LIST MARKER. A native `list-decimal` marker aligns to the li's
        first LINE BOX, so on a three-line row it floated down beside the middle. There is no CSS to
        pull a marker to the top, so the <ol> keeps the semantics and the digit is laid out here. */}
      <span className="shrink-0 w-3.5 pt-px text-right text-[13px] text-slate tabular-nums">
        {index}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium text-ink leading-snug">{headline}</p>
        {detail && <p className="mt-1 text-[13.5px] text-slate leading-snug">{detail}</p>}

        {finding.fix && (
          <p className="mt-1.5 text-[13.5px] text-ink/85 leading-relaxed">
            {/**
             * ⚠️ COMPUTED SINCE DAY ONE AND NEVER ONCE SHOWN. The model has been grading every
             * finding as a copy change, some design work, or a developer's job — and the report
             * threw it away, which is the same waste as the category enum, except this one is
             * genuinely decision-useful. It is how an owner picks what to do before lunch, and it
             * is the axis an agency gives you that a page checker does not.
             */}
            <span className="font-medium text-slate">{effortLabel(finding.effort)}: </span>
            {finding.fix}
          </p>
        )}

        {/* ⚠️ THE LINK IS OURS, THE KEY IS THE MODEL'S. See constants/citedSources — a URL the model
          typed looks verified right up until it 404s. */}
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
