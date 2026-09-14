"use client";

import SectionShot from "./SectionShot";

/**
 * What a visitor sees before they scroll, on both devices, side by side rather than in tabs. A
 * phone shows a third of what a desktop does, so an offer above the fold on a laptop can sit below
 * it on the phone most ad clicks come from. The findings about the first screen are listed here.
 *
 * Matched heights, not widths. At the same width the phone tile is several times the desktop's
 * height and runs off the panel.
 */
export default function FirstScreen({ auditId, devices = [], findings = [] }) {
  if (devices.length < 2) return null;

  return (
    <section>
      <h3 className="text-[13px] font-semibold text-ink uppercase tracking-wide mb-1">
        Above the fold
      </h3>
      <p className="text-[12.5px] text-slate leading-snug mb-2.5">
        A phone shows about a third of what a desktop does. Anything that has to be seen belongs here.
      </p>

      {/* The points come before the pictures: the claim first, the evidence under it. */}
      {findings.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {findings.map((f, i) => (
            <li key={i} className="flex gap-2 text-[13.5px] text-ink/80 leading-snug">
              <span className="text-slate shrink-0" aria-hidden="true">·</span>
              <span>{f.action || f.issue}</span>
            </li>
          ))}
        </ul>
      )}

      {/* 380px. Big enough to actually read the headline and see where the button sits, which is
        what makes the phone-versus-desktop difference legible rather than merely stated. */}
      <div className="flex items-start justify-center gap-4 h-[380px]">
        <SectionShot auditId={auditId} viewport="mobile" section={1} label="On a phone" fit="height" />
        <SectionShot auditId={auditId} viewport="desktop" section={1} label="On a desktop" fit="height" />
      </div>
    </section>
  );
}
