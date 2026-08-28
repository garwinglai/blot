"use client";

import usePageImage from "@/hooks/landingPage/usePageImage";

/**
 * The one screen of the page a finding is about.
 *
 * ⚠️ THIS REPLACED A FULL PAGE PINNED BESIDE THE REPORT, and the reason is that evidence belongs
 * WITH the claim. The old column spent a third of the panel showing mostly parts of the page no
 * finding was about, and left the owner to match a card to a place themselves. Here, opening a
 * finding shows the screen it is about — the same rectangle the model was looking at when it wrote
 * the finding, not a crop we invented around what we guessed it meant.
 *
 * ⚠️ RENDERS NOTHING WHEN THERE IS NOTHING, INCLUDING WHILE LOADING. A skeleton inside an expanding
 * card makes the card jump twice. The picture is supporting evidence: it can arrive late or not at
 * all, and the finding above it is complete either way.
 */
export default function SectionShot({ auditId, viewport, section, label, fit = "width" }) {
  const url = auditId && section > 0 && viewport
    ? `/api/landing-page/audits/${auditId}/shot?viewport=${viewport}&section=${section}`
    : null;
  const { image, state } = usePageImage(url);

  if (state !== "ready" || !image) return null;

  /**
   * ⚠️ TWO FITS, BECAUSE THE TWO USES WANT OPPOSITE THINGS. Under a finding there is one picture
   * and the panel's width is the natural size for it. Beside another render there are two with
   * wildly different shapes — a phone screen is more than twice as tall as it is wide, a desktop
   * screen wider than it is tall — and sizing those by width puts one four times the height of the
   * other and runs the section off the bottom of the panel. Height-fitted, both are whole.
   */
  const height = fit === "height";

  return (
    <figure className={height ? "flex h-full min-w-0 flex-col items-center" : "mt-2.5"}>
      <img
        src={image.src}
        alt={label || "The part of the page this is about"}
        className={`block rounded-md border border-silver ${height ? "min-h-0 flex-1 w-auto object-contain" : "w-full"}`}
        loading="lazy"
      />
      {label && <figcaption className="mt-1 shrink-0 text-[11px] text-slate">{label}</figcaption>}
    </figure>
  );
}
