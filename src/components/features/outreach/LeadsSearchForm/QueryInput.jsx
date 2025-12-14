"use client";

import { useState, useEffect, useRef } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";

const EXAMPLES = [
  "Coffee shops in Brooklyn with good reviews",
  "Toy stores and gift shops in Portland",
  "Food festivals and markets happening in Texas",
  "Local bakeries and cafes in Seattle",
  "Wedding venues with outdoor space in Colorado",
];

// Chat bubble style radius - curved except bottom-left
const BUBBLE_RADIUS = "12px 12px 12px 0";

// Animated dots for loading state
function AnimatedDots() {
  const [dots, setDots] = useState(".");

  useEffect(() => {
    const interval = setInterval(() => {
      setDots((prev) => (prev.length >= 3 ? "." : prev + "."));
    }, 400);
    return () => clearInterval(interval);
  }, []);

  return <span className="inline-block w-4 text-left">{dots}</span>;
}

export function QueryInput({
  query,
  setQuery,
  onRefine,
  isRefining,
  refinementNote,
  refinementError,
  onQueryChange,
  typewriterText,
  isTypewriting,
}) {
  const [showExamples, setShowExamples] = useState(false);
  const [displayText, setDisplayText] = useState("");
  const typewriterRef = useRef(null);

  // Typewriter effect
  useEffect(() => {
    if (isTypewriting && typewriterText) {
      setDisplayText("");
      let i = 0;
      const speed = 25; // ms per character

      typewriterRef.current = setInterval(() => {
        if (i < typewriterText.length) {
          setDisplayText(typewriterText.slice(0, i + 1));
          i++;
        } else {
          clearInterval(typewriterRef.current);
          // Set the final query value
          setQuery(typewriterText);
        }
      }, speed);

      return () => {
        if (typewriterRef.current) {
          clearInterval(typewriterRef.current);
        }
      };
    }
  }, [isTypewriting, typewriterText, setQuery]);

  const canRefine = query.trim().length > 0 && !isTypewriting;

  const handleChange = (e) => {
    setQuery(e.target.value);
    // Notify parent to clear refinement state when user types
    if (onQueryChange) onQueryChange();
  };

  // Show typewriter text while typing, otherwise show query
  const textValue = isTypewriting ? displayText : query;

  return (
    <div className="space-y-3">
      {/* Query Input - styled like home chat bubble with refine button inside */}
      <div
        className="bg-ink border border-slate flex flex-col"
        style={{ borderRadius: BUBBLE_RADIUS }}
      >
        <textarea
          value={textValue}
          onChange={handleChange}
          placeholder="Describe who you're looking for..."
          rows={2}
          disabled={isRefining || isTypewriting}
          className="w-full px-5 pt-4 pb-2 bg-transparent text-paper placeholder:text-slate outline-none resize-none disabled:opacity-70"
          style={{ caretColor: "#faf8f5" }}
        />
        {/* Bottom row with refine button */}
        <div className="flex items-center justify-end px-4 pb-3">
          <button
            onClick={onRefine}
            disabled={!canRefine || isRefining || isTypewriting}
            className="px-3 py-1.5 text-xs text-paper border border-paper/30 rounded-lg hover:bg-paper/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
          >
            {isRefining ? (
              <>
                Optimising<AnimatedDots />
              </>
            ) : (
              "Let Blot optimise your query"
            )}
          </button>
        </div>
      </div>

      {/* Refinement note - shows what was changed */}
      {refinementNote && (
        <p className="text-xs text-slate/70">{refinementNote}</p>
      )}

      {/* Error message - query too far off */}
      {refinementError && (
        <p className="text-xs text-red-400">{refinementError}</p>
      )}

      {/* Examples dropdown toggle - below left */}
      <button
        onClick={() => setShowExamples(!showExamples)}
        className="flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
      >
        See examples
        <ChevronDownIcon
          className={`w-3 h-3 transition-transform ${showExamples ? "rotate-180" : ""}`}
        />
      </button>

      {/* Collapsible examples */}
      {showExamples && (
        <div className="flex flex-col gap-1">
          {EXAMPLES.map((example, i) => (
            <button
              key={i}
              onClick={() => {
                setQuery(example);
                setShowExamples(false);
              }}
              className="text-xs text-slate/80 hover:text-ink text-left transition-colors py-0.5"
            >
              {example}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
