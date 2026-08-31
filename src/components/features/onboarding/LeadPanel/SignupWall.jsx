"use client";

import { LockClosedIcon } from "@heroicons/react/24/outline";
import { SCRIPT } from "@/content/onboardingScript";
import { severityLabel } from "@/components/features/platform/panels/LandingPanel/auditPresentation";

/**
 * What the fixes look like from outside.
 *
 * ⚠️ THE BARS ARE FAKE AND THAT IS THE ENTIRE POINT. Nothing here is a real
 * finding blurred with a CSS filter, because a blurred DOM node still hands the
 * text to anyone who opens devtools, and the wall's whole job is holding that
 * back. The findings never reach the browser at all — leadStore.toPublicAudit
 * strips them server-side before the row is serialized. This draws the SHAPE of
 * what is behind it and nothing else.
 *
 * ⚠️ THE COUNTS ARE REAL. "1 critical, 4 worth fixing" comes back with the
 * audit, and it is the difference between a wall and a bluff: it says how much
 * is there without being any of it. A stranger who has just watched Blot read
 * their page can check that number against the rest of the report, which is
 * exactly the sort of thing this reader checks.
 *
 * ⚠️ NOT A PAYWALL, AND IT SHOULD NOT LOOK LIKE ONE. They already paid, with an
 * email address and two minutes. The tone is "here is where yours are", not
 * "upgrade to continue".
 */

// Ragged on purpose. Four bars of identical width read as a loading skeleton,
// which promises the content is about to arrive on its own.
const ROWS = [
  { title: "78%", body: ["94%", "61%"] },
  { title: "64%", body: ["88%"] },
  { title: "83%", body: ["72%", "45%"] },
];

function GhostRow({ shape }) {
  return (
    <li className="space-y-1.5">
      <div className="h-3 rounded bg-ink/12" style={{ width: shape.title }} />
      {shape.body.map((w, i) => (
        <div key={i} className="h-2 rounded bg-ink/7" style={{ width: w }} />
      ))}
    </li>
  );
}

export default function SignupWall({ counts = {}, total = 0, onUnlock }) {
  const countLine = ["critical", "important", "minor"]
    .filter((s) => counts[s])
    .map((s) => `${counts[s]} ${severityLabel(s).toLowerCase()}`)
    .join(", ");

  return (
    <section aria-labelledby="wall-heading">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3
          id="wall-heading"
          className="text-[13px] font-semibold uppercase tracking-wide text-ink"
        >
          What to change
        </h3>
        {countLine && <span className="text-[12px] text-slate">{countLine}</span>}
      </div>

      <div className="relative overflow-hidden rounded-lg border border-silver/30">
        {/* aria-hidden: a screen reader has no use for three decorative bars,
            and reading them out would be worse than silence. The real content
            of this region is the heading and the button. */}
        <ul aria-hidden="true" className="space-y-4 p-4 blur-[2px]">
          {ROWS.map((shape, i) => (
            <GhostRow key={i} shape={shape} />
          ))}
        </ul>

        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper/75 px-6 text-center backdrop-blur-[1px]">
          <LockClosedIcon className="h-4 w-4 text-slate" aria-hidden="true" />
          <p className="max-w-xs text-[13.5px] leading-relaxed text-ink">
            {total > 0
              ? `${total} ${total === 1 ? "fix" : "fixes"}, ranked by what they are costing you.`
              : SCRIPT.ready.wall}
          </p>
          <button
            type="button"
            onClick={onUnlock}
            className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90"
          >
            {SCRIPT.ready.cta}
          </button>
        </div>
      </div>
    </section>
  );
}
