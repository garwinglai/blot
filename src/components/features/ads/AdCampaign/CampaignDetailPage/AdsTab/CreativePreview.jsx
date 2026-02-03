"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { getHighResUrl } from "./creativePreviewUtils";
import CreativePreviewThumbnail from "./CreativePreviewThumbnail";
import CreativePreviewTooltip from "./CreativePreviewTooltip";

export default function CreativePreview({ creative }) {
  const [isHovered, setIsHovered] = useState(false);
  const [tooltipStyle, setTooltipStyle] = useState({});
  const containerRef = useRef(null);

  const smallThumb = creative?.thumbnailUrl || creative?.imageUrl;
  const baseImage = creative?.imageUrl || creative?.thumbnailUrl;
  const headline = creative?.title || creative?.headline;
  const body = creative?.body || creative?.description;
  const cta = creative?.callToActionDisplay;
  const fullImage = baseImage ? getHighResUrl(baseImage) : null;
  const hasContent = smallThumb || headline || body;

  useEffect(() => {
    if (isHovered && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const popupHeight = 400;
      const popupWidth = 288;
      const spaceBelow = window.innerHeight - rect.bottom;
      const showAbove = spaceBelow < popupHeight;
      setTooltipStyle({
        position: "fixed",
        left: Math.min(rect.left, window.innerWidth - popupWidth - 16),
        top: showAbove ? rect.top - popupHeight - 8 : rect.bottom + 8,
        zIndex: 9999,
      });
    }
  }, [isHovered]);

  return (
    <div
      ref={containerRef}
      className="relative"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <CreativePreviewThumbnail url={smallThumb} />
      {hasContent && isHovered && typeof document !== "undefined" &&
        createPortal(
          <CreativePreviewTooltip
            imageUrl={fullImage}
            headline={headline}
            body={body}
            cta={cta}
            style={tooltipStyle}
          />,
          document.body
        )}
    </div>
  );
}
