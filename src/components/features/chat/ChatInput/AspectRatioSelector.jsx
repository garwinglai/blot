"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronDownIcon, CheckIcon } from "@heroicons/react/24/outline";

/** Aspect ratios — keys match API (blotCampaignTools, fal, etc.) */
const ASPECT_OPTIONS = [
  { id: "portrait_4x5", label: "4:5" },
  { id: "story", label: "9:16" },
  { id: "square", label: "1:1" },
];

const DEFAULT_ASPECT = "square";

export default function AspectRatioSelector({ value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const selected = ASPECT_OPTIONS.find((o) => o.id === (value || DEFAULT_ASPECT)) || ASPECT_OPTIONS[0];

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  const handleSelect = (option) => {
    onChange(option.id);
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs text-slate/70 hover:text-slate transition-colors border border-slate/40 rounded-lg"
      >
        <span className="text-xs text-paper/90">aspect {selected.label}</span>
        <ChevronDownIcon
          className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute bottom-full right-0 mb-2 bg-ink border border-slate/30 rounded-lg overflow-hidden z-50 min-w-[120px]"
          >
            <div className="py-1">
              {ASPECT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelect(option)}
                  className="flex items-center justify-between w-full px-3 py-1.5 text-left transition-colors hover:bg-slate/20"
                >
                  <span className={`text-xs ${selected.id === option.id ? "text-paper font-medium" : "text-paper/70"}`}>
                    {option.label}
                  </span>
                  {selected.id === option.id && (
                    <CheckIcon className="w-3 h-3 text-grape" />
                  )}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
