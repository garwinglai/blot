"use client";

import { useState } from "react";

/**
 * The creative itself inside a placement preview — image or video.
 *
 * Video autoplays muted and loops, which is how video ads actually behave in
 * Feed, Stories, and Reels. No controls: the preview is here to show what the
 * ad looks like in the placement, not to be a player. #t=0.1 gives a painted
 * first frame if autoplay is blocked (Low Power Mode, reduced-motion browsers).
 *
 * `natural` (the Feed "auto" ratio) sizes the media by its own aspect instead
 * of a fixed frame. An <img> does that for free, but a <video> has no intrinsic
 * size until metadata loads, so it would collapse to zero height first and then
 * jump. We hold a 1:1 frame until onLoadedMetadata reports the real dimensions.
 */
export default function PreviewMedia({ asset, className = "", style, natural = false }) {
  const isVideo = (asset?.mime_type || "").startsWith("video/");
  const [ratio, setRatio] = useState(null);

  if (isVideo) {
    return (
      <video
        src={`${asset.url}#t=0.1`}
        className={className}
        style={natural ? { ...style, aspectRatio: ratio || "1 / 1" } : style}
        onLoadedMetadata={(e) => {
          const { videoWidth: w, videoHeight: h } = e.currentTarget;
          if (natural && w && h) setRatio(`${w} / ${h}`);
        }}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
      />
    );
  }

  return <img src={asset.url} alt="" className={className} style={style} />;
}

/** True when the asset can render in a preview at all. */
export function hasPreviewableMedia(asset) {
  return Boolean(asset?.url);
}
