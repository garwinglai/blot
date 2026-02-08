"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronDownIcon, SparklesIcon } from "@heroicons/react/24/outline";

/** Client-side model list — keys match modelRegistry.js on the server */
const MODELS = [
  { id: "claude-sonnet",    name: "Claude Sonnet 4",   desc: "Creative quality" },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash",  desc: "Fast & cheap" },
  { id: "gpt-5.2",          name: "GPT-5.2",           desc: "All-around" },
];

export default function ModelSelector({ selectedModel, onSelect }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const isAuto = selectedModel === "auto";
  const selected = MODELS.find((m) => m.id === selectedModel);
  const displayName = isAuto ? "Auto" : (selected?.name || "Auto");

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs text-slate/70 hover:text-slate transition-colors"
      >
        {isAuto && <SparklesIcon className="w-3 h-3 text-grape/70" />}
        <span className="text-paper/90">{displayName}</span>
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
            className="absolute bottom-full right-0 mb-2 bg-ink border border-slate/30 rounded-lg overflow-hidden z-50 min-w-[220px]"
          >
            {/* Auto option */}
            <button
              onClick={() => { onSelect("auto"); setIsOpen(false); }}
              className={`flex items-center justify-between w-full px-3 py-2 text-left transition-colors hover:bg-slate/20 ${
                isAuto ? "bg-slate/15" : ""
              }`}
            >
              <div className="flex items-center gap-2">
                <SparklesIcon className="w-3.5 h-3.5 text-grape/70" />
                <span className="text-xs text-paper font-medium">Auto</span>
              </div>
              <span className="text-[10px] text-slate/50">Best for task</span>
            </button>

            <div className="border-t border-slate/20" />

            {/* Model list */}
            {MODELS.map((model) => (
              <button
                key={model.id}
                onClick={() => { onSelect(model.id); setIsOpen(false); }}
                className={`flex items-center justify-between w-full px-3 py-2 text-left transition-colors hover:bg-slate/20 ${
                  model.id === selectedModel ? "bg-slate/15" : ""
                }`}
              >
                <span className="text-xs text-paper">{model.name}</span>
                <span className="text-[10px] text-slate/50">{model.desc}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
