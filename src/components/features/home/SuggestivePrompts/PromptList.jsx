"use client";

import { XMarkIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { motion, AnimatePresence } from "motion/react";

export default function PromptList({ category, prompts, onSelect, onClose }) {
  if (!category || !prompts?.length) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: "auto" }}
        exit={{ opacity: 0, height: 0 }}
        transition={{ duration: 0.2 }}
        className="overflow-hidden rounded-lg border border-slate/30 bg-paper shadow-lg max-h-[min(320px,calc(100vh-8rem))] flex flex-col"
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-slate/20 shrink-0">
          <span className="text-xs font-medium text-slate">{category.label}</span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate hover:text-ink hover:bg-slate/10 transition-colors"
            aria-label="Close suggestions"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        </div>
        <div className="py-1 overflow-y-auto min-h-0">
          {prompts.map((text, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onSelect(text)}
              className="flex items-center justify-between w-full px-3 py-2 text-left text-sm text-ink hover:bg-slate/10 transition-colors"
              aria-label={`Use: ${text}`}
            >
              <span className="pr-2">{text}</span>
              <ChevronRightIcon className="w-4 h-4 flex-shrink-0 text-slate/50" />
            </button>
          ))}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
