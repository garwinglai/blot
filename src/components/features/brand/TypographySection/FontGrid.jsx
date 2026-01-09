"use client";

import { useEffect, useRef } from "react";
import { loadFont } from "./fontData";

export default function FontGrid({ fonts, onSelect }) {
  const listRef = useRef(null);

  // Lazy load fonts as user scrolls
  useEffect(() => {
    if (!listRef.current || fonts.length === 0) return;

    // Load first batch immediately
    fonts.slice(0, 15).forEach((font) => loadFont(font.name));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const fontName = entry.target.dataset.font;
            if (fontName) loadFont(fontName);
          }
        });
      },
      { root: listRef.current, rootMargin: "100px" }
    );

    const items = listRef.current.querySelectorAll("[data-font]");
    items.forEach((item) => observer.observe(item));

    return () => observer.disconnect();
  }, [fonts]);

  return (
    <div ref={listRef} className="max-h-64 overflow-y-auto">
      {fonts.length === 0 ? (
        <p className="text-sm text-slate/60 text-center py-4">No fonts found</p>
      ) : (
        <div className="space-y-1">
          {fonts.map((font) => (
            <button
              key={font.name}
              data-font={font.name}
              onClick={() => onSelect(font.name)}
              className="w-full text-left px-3 py-2 rounded-lg text-sm text-ink hover:bg-silver/30 transition-colors"
              style={{ fontFamily: `"${font.name}", sans-serif` }}
            >
              {font.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
