"use client";

import { useState, useRef, useCallback } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "../hooks";
import { FEATURES } from "../data";

export default function FeaturesDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const handleClose = useCallback(() => setIsOpen(false), []);
  useClickOutside(dropdownRef, handleClose, isOpen);

  const handleFeatureClick = (href) => {
    setIsOpen(false);
    const element = document.querySelector(href);
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-sm text-ink hover:text-slate transition-colors"
      >
        Features
        <ChevronDownIcon
          className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute top-full mt-2 left-0 bg-paper border border-silver/30 rounded-lg shadow-lg py-2 w-48 z-50">
          {FEATURES.map((feature) => (
            <button
              key={feature.name}
              onClick={() => handleFeatureClick(feature.href)}
              className="w-full text-left flex items-center gap-3 px-4 py-2 text-sm text-slate hover:bg-silver/10 hover:text-ink transition-colors"
            >
              {feature.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
