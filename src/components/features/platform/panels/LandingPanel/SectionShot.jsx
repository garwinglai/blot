"use client";

import usePageImage from "@/hooks/landingPage/usePageImage";

/**
 * One screen of the page: the same rectangle the model was looking at when it wrote its findings,
 * not a crop invented around them.
 *
 * Renders nothing until the image is ready, including while loading. The picture is supporting
 * evidence, and what surrounds it is complete without it.
 */
export default function SectionShot({ auditId, viewport, section, label, fit = "width" }) {
  const url = auditId && section > 0 && viewport
    ? `/api/landing-page/audits/${auditId}/shot?viewport=${viewport}&section=${section}`
    : null;
  const { image, state } = usePageImage(url);

  if (state !== "ready" || !image) return null;

  /**
   * Two fits. "width" fills its container's width. Side by side (FirstScreen), a phone screen and a
   * desktop screen differ too much in shape to size by width, so both fit to height.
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
