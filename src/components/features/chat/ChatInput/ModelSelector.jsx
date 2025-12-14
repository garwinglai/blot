"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

const MODELS = [
  {
    id: "splot-4.5",
    name: "Splot 4.5",
    note: "Custom built on Claude by Anthropic",
    available: true,
  },
  {
    id: "smudge-5",
    name: "Smudge 5",
    note: "In Development",
    available: false,
  },
];

export default function ModelSelector({ selectedModel, onSelect }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const selected = MODELS.find((m) => m.id === selectedModel) || MODELS[0];

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs text-slate/70 hover:text-slate transition-colors"
      >
        <span>Model:</span>
        <span className="text-paper/90">{selected.name}</span>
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
            className="absolute top-full right-0 mt-2 bg-ink border border-slate/30 rounded overflow-hidden z-50"
          >
            {MODELS.map((model) => (
              <button
                key={model.id}
                onClick={() => {
                  if (model.available) {
                    onSelect(model.id);
                    setIsOpen(false);
                  }
                }}
                disabled={!model.available}
                className={`flex items-center px-3 py-1.5 text-left whitespace-nowrap transition-colors ${
                  model.available
                    ? "hover:bg-slate/20 cursor-pointer"
                    : "cursor-not-allowed"
                } ${model.id === selectedModel ? "bg-slate/20" : ""}`}
              >
                <span
                  className={`text-xs w-20 ${model.available ? "text-paper" : "text-paper/50"}`}
                >
                  {model.name}
                </span>
                <span
                  className={`text-xs ${model.available ? "text-slate/60" : "text-paper/40"}`}
                >
                  : {model.note}
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
