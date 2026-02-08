"use client";

import { useState, useRef, useEffect } from "react";
import { AnimatePresence } from "motion/react";
import CategoryRow from "./CategoryRow";
import PromptList from "./PromptList";
import { PROMPT_CATEGORIES } from "./promptsConfig";

export default function SuggestivePrompts({ onSelectPrompt, className = "", buttonClass = "", compact = false }) {
  const [selectedId, setSelectedId] = useState(null);
  const containerRef = useRef(null);

  const category = selectedId
    ? PROMPT_CATEGORIES.find((c) => c.id === selectedId)
    : null;

  useEffect(() => {
    if (!selectedId) return;
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setSelectedId(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [selectedId]);

  const handleSelectPrompt = (text) => {
    onSelectPrompt(text);
    setSelectedId(null);
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <CategoryRow
        selectedId={selectedId}
        onSelect={setSelectedId}
        buttonClass={buttonClass}
        compact={compact}
      />
      <AnimatePresence mode="wait">
        {category && (
          <div className="absolute top-full left-0 mt-1 z-50">
            <PromptList
              key={category.id}
              category={category}
              prompts={category.prompts}
              onSelect={handleSelectPrompt}
              onClose={() => setSelectedId(null)}
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
