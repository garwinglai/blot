"use client";

import { useEffect, useRef } from "react";
import { loadFont } from "@/components/features/brand/TypographySection/fontData";

const CURATED_FONTS = [
  "Inter",
  "Outfit",
  "Playfair Display",
  "Poppins",
  "Montserrat",
  "Bangers",
];

export default function CanvasFontPicker({ currentFont, onSelect, brandFonts = [], onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose?.();
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  const allFonts = [...new Set([...CURATED_FONTS, ...brandFonts])];

  useEffect(() => {
    allFonts.forEach((f) => loadFont(f));
  }, [allFonts.join(",")]);

  return (
    <div
      ref={ref}
      className="absolute top-full left-0 mt-1 bg-paper border border-slate/20 rounded-lg shadow-lg z-50 w-48 max-h-52 overflow-y-auto py-1"
    >
      {allFonts.map((font) => (
        <button
          key={font}
          type="button"
          onClick={() => { onSelect(font); onClose?.(); }}
          className={`w-full text-left px-3 py-1.5 text-sm hover:bg-slate/10 transition-colors ${
            currentFont === font ? "bg-plum/10 text-plum font-medium" : "text-ink"
          }`}
          style={{ fontFamily: font }}
        >
          {font}
        </button>
      ))}
    </div>
  );
}
