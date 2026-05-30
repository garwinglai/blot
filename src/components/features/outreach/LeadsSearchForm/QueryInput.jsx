"use client";

import { AnimatedDots, ErrorMessage } from "@/components/ui";
import { useTypewriter } from "@/hooks";
import { QueryExamples } from "./QueryExamples";

const BUBBLE_RADIUS = "12px 12px 12px 0";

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
  const { displayText } = useTypewriter({
    text: typewriterText,
    enabled: isTypewriting,
    speed: 25,
    onComplete: () => setQuery(typewriterText),
  });

  const canRefine = query.trim().length > 0 && !isTypewriting;
  const textValue = isTypewriting ? displayText : query;

  const handleChange = (e) => {
    setQuery(e.target.value);
    onQueryChange?.();
  };

  return (
    <div className="space-y-3">
      <div className="bg-coal border border-slate flex flex-col" style={{ borderRadius: BUBBLE_RADIUS }}>
        <textarea
          value={textValue}
          onChange={handleChange}
          placeholder="Describe who you're looking for..."
          rows={2}
          disabled={isRefining || isTypewriting}
          className="w-full px-5 pt-4 pb-2 bg-transparent text-cream placeholder:text-slate outline-none resize-none disabled:opacity-70"
          style={{ caretColor: "var(--color-paper)" }}
        />
        <div className="flex items-center justify-end px-4 pb-3">
          <button
            onClick={onRefine}
            disabled={!canRefine || isRefining || isTypewriting}
            className="px-3 py-1.5 text-xs text-cream border border-cream/30 rounded-lg hover:bg-paper/10 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
          >
            {isRefining ? <>Optimising<AnimatedDots /></> : "Let Blot optimise your query"}
          </button>
        </div>
      </div>

      {refinementNote && <p className="text-xs text-slate/70">{refinementNote}</p>}
      <ErrorMessage message={refinementError} className="text-xs" />
      <QueryExamples onSelect={setQuery} />
    </div>
  );
}
