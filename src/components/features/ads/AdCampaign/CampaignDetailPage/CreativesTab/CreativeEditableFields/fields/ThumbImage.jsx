"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Fixed-box thumbnail (image or video) with a skeleton shimmer until it paints.
 * Gives feedback while a thumbnail loads — notably right after the Format toggle
 * swaps single-image ↔ carousel and the thumbnails re-resolve, so the box never
 * flashes empty. Media already cached (complete at mount) skips the skeleton so
 * there's no false flash. Fills its parent; the parent owns the size/shape.
 */
export default function ThumbImage({ src, alt = "", isVideo = false }) {
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    setLoaded(false);
    const el = ref.current;
    if (!el) return;
    // Cached media can already be ready at mount, so onLoad/onLoadedData never
    // fires — settle immediately in that case.
    if (isVideo) {
      if (el.readyState >= 2) setLoaded(true);
    } else if (el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [src, isVideo]);

  const mediaClass = `w-full h-full object-cover transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`;

  return (
    <div className="relative w-full h-full">
      {!loaded && <div className="absolute inset-0 animate-pulse bg-slate/15" aria-hidden="true" />}
      {isVideo ? (
        <video
          ref={ref}
          src={`${src}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          onLoadedData={() => setLoaded(true)}
          className={mediaClass}
        />
      ) : (
        <img
          ref={ref}
          src={src}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          className={mediaClass}
        />
      )}
    </div>
  );
}
