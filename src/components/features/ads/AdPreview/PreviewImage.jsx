"use client";

import { useState } from "react";

/**
 * Image display with zoom/expand capability
 */
export default function PreviewImage({ src, alt = "Generated ad" }) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!src) return null;

  return (
    <>
      {/* Image Preview */}
      <div
        className="relative rounded-xl overflow-hidden border border-silver/30 bg-silver/10 cursor-zoom-in"
        onClick={() => setIsExpanded(true)}
      >
        <img src={src} alt={alt} className="w-full h-auto" />
        <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity bg-black/20">
          <span className="text-white text-sm font-medium">Click to expand</span>
        </div>
      </div>

      {/* Expanded Modal */}
      {isExpanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 cursor-zoom-out"
          onClick={() => setIsExpanded(false)}
        >
          <img
            src={src}
            alt={alt}
            className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg"
          />
        </div>
      )}
    </>
  );
}
