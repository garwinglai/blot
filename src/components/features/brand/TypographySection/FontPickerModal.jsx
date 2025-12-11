"use client";

import { useState, useEffect, useRef } from "react";

// Curated Google Fonts organized by category
const GOOGLE_FONTS = [
  // Serif
  { name: "Playfair Display", category: "serif" },
  { name: "Merriweather", category: "serif" },
  { name: "Lora", category: "serif" },
  { name: "Crimson Text", category: "serif" },
  { name: "EB Garamond", category: "serif" },
  { name: "Libre Baskerville", category: "serif" },
  { name: "Source Serif Pro", category: "serif" },
  { name: "Cormorant Garamond", category: "serif" },
  { name: "Spectral", category: "serif" },
  { name: "Bitter", category: "serif" },
  { name: "Noto Serif", category: "serif" },
  { name: "PT Serif", category: "serif" },
  // Sans-Serif
  { name: "Inter", category: "sans" },
  { name: "Roboto", category: "sans" },
  { name: "Open Sans", category: "sans" },
  { name: "Poppins", category: "sans" },
  { name: "Montserrat", category: "sans" },
  { name: "Lato", category: "sans" },
  { name: "Nunito", category: "sans" },
  { name: "Work Sans", category: "sans" },
  { name: "Raleway", category: "sans" },
  { name: "DM Sans", category: "sans" },
  { name: "Source Sans Pro", category: "sans" },
  { name: "Outfit", category: "sans" },
  { name: "Plus Jakarta Sans", category: "sans" },
  { name: "Manrope", category: "sans" },
  { name: "Figtree", category: "sans" },
  // Display
  { name: "Bebas Neue", category: "display" },
  { name: "Oswald", category: "display" },
  { name: "Abril Fatface", category: "display" },
  { name: "Righteous", category: "display" },
  { name: "Archivo Black", category: "display" },
  { name: "Anton", category: "display" },
  { name: "Alfa Slab One", category: "display" },
  { name: "Bowlby One SC", category: "display" },
  { name: "Rubik Mono One", category: "display" },
  { name: "Black Ops One", category: "display" },
  // Handwriting/Script
  { name: "Caveat", category: "script" },
  { name: "Dancing Script", category: "script" },
  { name: "Pacifico", category: "script" },
  { name: "Satisfy", category: "script" },
  { name: "Great Vibes", category: "script" },
  { name: "Sacramento", category: "script" },
  { name: "Kalam", category: "script" },
  { name: "Indie Flower", category: "script" },
  { name: "Patrick Hand", category: "script" },
  { name: "Shadows Into Light", category: "script" },
  // Monospace
  { name: "JetBrains Mono", category: "mono" },
  { name: "Fira Code", category: "mono" },
  { name: "Source Code Pro", category: "mono" },
  { name: "IBM Plex Mono", category: "mono" },
  { name: "Roboto Mono", category: "mono" },
  { name: "Space Mono", category: "mono" },
  { name: "Ubuntu Mono", category: "mono" },
  { name: "Inconsolata", category: "mono" },
];

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "serif", label: "Serif" },
  { id: "sans", label: "Sans" },
  { id: "display", label: "Display" },
  { id: "script", label: "Script" },
  { id: "mono", label: "Mono" },
];

// Track which fonts have been loaded
const loadedFonts = new Set();

function loadFont(fontName) {
  if (loadedFonts.has(fontName)) return;
  loadedFonts.add(fontName);

  const link = document.createElement("link");
  link.href = `https://fonts.googleapis.com/css2?family=${fontName.replace(/ /g, "+")}&display=swap`;
  link.rel = "stylesheet";
  document.head.appendChild(link);
}

export default function FontPickerModal({ isOpen, onClose, onSelect, selectedFonts = [] }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const listRef = useRef(null);

  // Filter fonts based on search and category
  const filteredFonts = GOOGLE_FONTS.filter((font) => {
    const matchesSearch = font.name.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = category === "all" || font.category === category;
    const notAlreadySelected = !selectedFonts.includes(font.name);
    return matchesSearch && matchesCategory && notAlreadySelected;
  });

  // Load visible fonts when modal opens
  useEffect(() => {
    if (!isOpen) return;

    // Load first batch of fonts
    filteredFonts.slice(0, 15).forEach((font) => loadFont(font.name));
  }, [isOpen, filteredFonts]);

  // Lazy load fonts as user scrolls
  useEffect(() => {
    if (!isOpen || !listRef.current) return;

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
  }, [isOpen, filteredFonts]);

  // Reset search when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setCategory("all");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-md mx-4 overflow-hidden">
        {/* Title */}
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">Pick a font</h3>
        </div>

        <div className="border-t border-silver/30" />

        {/* Search */}
        <div className="px-6 py-4">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search fonts..."
            className="w-full bg-silver/20 rounded-lg px-4 py-2 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/50"
          />
        </div>

        {/* Category Pills */}
        <div className="px-6 pb-4 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setCategory(cat.id)}
              className={`
                px-3 py-1 rounded-md text-xs font-medium transition-colors
                ${category === cat.id
                  ? "bg-ink text-paper"
                  : "bg-silver/30 text-slate hover:bg-silver/50"
                }
              `}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Font List */}
        <div
          ref={listRef}
          className="px-6 pb-6 max-h-64 overflow-y-auto"
        >
          {filteredFonts.length === 0 ? (
            <p className="text-sm text-slate/60 text-center py-4">No fonts found</p>
          ) : (
            <div className="space-y-1">
              {filteredFonts.map((font) => (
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
      </div>
    </div>
  );
}
