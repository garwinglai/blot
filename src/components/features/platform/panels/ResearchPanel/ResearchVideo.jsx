"use client";

/**
 * The modal creative video with the browser's native controls (play, scrub,
 * volume, fullscreen). No custom overlay — the native control bar handles it.
 */
export default function ResearchVideo({ src, poster, onError, className }) {
  return (
    <video
      src={src}
      poster={poster}
      onError={onError}
      controls
      playsInline
      className={className}
    />
  );
}
