"use client";

import SectionShot from "./SectionShot";

/**
 * What a visitor sees before they scroll, on both devices, side by side.
 *
 * ⚠️ SIDE BY SIDE, NOT TABS, AND THAT DECIDED THE WHOLE REPORT'S SHAPE. Mobile and desktop tabs
 * were the obvious answer and the wrong one: a comparison you have to flip between is not a
 * comparison. This is the one place the two devices genuinely differ in a way the owner can act on
 * — a phone shows a third of what a desktop does, so an offer that clears the fold on a laptop can
 * sit entirely below it on the device nearly every ad click comes from. Seeing them together IS the
 * point. Everything else in the report is true of both devices, which is why it stays one column.
 *
 * ⚠️ IT SHIPPED AS TWO PICTURES AND A CAPTION, WHICH IS A SECTION THAT ASKS A QUESTION AND DOES NOT
 * ANSWER IT. The findings about the first screen existed — they were just further down, mixed into
 * the main list, so the owner had to hold two screenshots in their head while reading a list to
 * work out which items were about them. They are pulled up here, where the evidence already is.
 *
 * ⚠️ MATCHED HEIGHTS, NOT MATCHED WIDTHS. Equal width is the honest way to compare two renders and
 * a terrible way to fit them on a screen: a phone screen is 640x1344 and a desktop 1024x640, so at
 * the same width the phone tile is four times the height of the desktop one and the section runs
 * off the bottom of the panel. At the same HEIGHT both are fully visible, and the phone being
 * narrow and the desktop wide is itself the thing being shown.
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

      {/* ⚠️ THE POINTS COME BEFORE THE PICTURES. Underneath, they read as captions on two
        screenshots; above, the screenshots become the evidence for them. It is the same ordering
        rule as the findings themselves — the claim first, the proof under it. */}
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
