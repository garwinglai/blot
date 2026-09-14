"use client";

import { useEffect, useRef, useState } from "react";
import usePageImage from "@/hooks/landingPage/usePageImage";

/**
 * The whole page, as the owner would scroll it, with the place a finding is about banded. Shown in
 * PageDrawer.
 *
 * ⚠️ The scroll math depends on the render width matching the tiler's. A finding's `section` comes
 * from slicing the page into one-screen tiles at VIEWPORTS[viewport].width, and the API renders this
 * image at the same width and returns `sectionHeight` in those pixels. Section N begins at
 * (N-1) * sectionHeight, scaled by the drawn width.
 */
export default function PageViewer({ auditId, viewport = "mobile", activeSection = 0 }) {
  const { image, state } = usePageImage(
    auditId ? `/api/landing-page/audits/${auditId}/page?viewport=${viewport}` : null,
    { headers: ["X-Page-Width", "X-Page-Section-Height", "X-Page-Truncated"] },
  );

  // How wide we are ACTUALLY drawing the image. Read from the DOM rather than assumed, because the
  // panel is resizable — and held in state, not a ref, because the band's position is rendered
  // output: a ref would leave it drawn at the wrong offset until something else re-rendered.
  const [renderedWidth, setRenderedWidth] = useState(0);
  const scrollRef = useRef(null);
  const imgRef = useRef(null);

  const width = Number(image?.["X-Page-Width"]) || 640;
  const sectionHeight = Number(image?.["X-Page-Section-Height"]) || 1344;
  const truncated = image?.["X-Page-Truncated"] === "1";

  // Track the drawn width so the band stays aligned when the panel is resized.
  useEffect(() => {
    const el = imgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => setRenderedWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [state]);

  // Scroll the banded section into view when a finding is selected, or when the device is switched
  // while one is — the same place on the other render is the point of switching.
  useEffect(() => {
    if (!image || !activeSection || !scrollRef.current || !renderedWidth) return;
    scrollRef.current.scrollTo({
      top: (activeSection - 1) * sectionHeight * (renderedWidth / width),
      behavior: "smooth",
    });
  }, [activeSection, image, renderedWidth, sectionHeight, width]);

  if (state === "loading") {
    return <div className="h-full rounded-lg bg-slate/5 animate-pulse" aria-hidden="true" />;
  }
  // Nothing to show, and nothing worth saying: the report stands on its own without the picture.
  if (state !== "ready" || !image) return null;

  const scale = renderedWidth ? renderedWidth / width : 0;

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto rounded-lg bg-paper/40">
      {/* The phone render is held narrower than the desktop one with a clamped percentage, so it
          is not blown up past life size and both scale with the panel.

          ⚠️ The band is positioned inside this wrapper, not the scroller, so it spans only the
          centred image. */}
      <div
        className="relative mx-auto w-full"
        style={{ maxWidth: viewport === "desktop" ? "100%" : "clamp(220px, 46%, 560px)" }}
      >
        <img
          ref={imgRef}
          src={image.src}
          alt={`The page Blot read, on ${viewport === "desktop" ? "a desktop" : "a phone"}`}
          className="w-full block"
          onLoad={(e) => setRenderedWidth(e.currentTarget.clientWidth)}
        />
        {activeSection > 0 && scale > 0 && (
          <div
            className="absolute left-0 right-0 border-y-2 border-plum bg-plum/10 pointer-events-none transition-all"
            style={{ top: (activeSection - 1) * sectionHeight * scale, height: sectionHeight * scale }}
            aria-hidden="true"
          />
        )}
      </div>
      {truncated && (
        <p className="px-3 py-2 text-center text-[11px] text-slate">
          This page is longer than the capture. Blot read what is shown here.
        </p>
      )}
    </div>
  );
}
