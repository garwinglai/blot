"use client";

/**
 * Quick edit suggestion chips
 */
const SUGGESTIONS = [
  { label: "Remove background", prompt: "Remove the background, keep only the main subject" },
  { label: "Add sparkles", prompt: "Add subtle sparkle and glow effects" },
  { label: "Make brighter", prompt: "Increase brightness and vibrancy" },
  { label: "Vintage look", prompt: "Apply a warm vintage film aesthetic" },
  { label: "Add shadows", prompt: "Add natural drop shadows for depth" },
  { label: "Blur background", prompt: "Blur the background for depth of field effect" },
];

export default function EditSuggestions({ onSelect, disabled }) {
  return (
    <div className="flex flex-wrap gap-2">
      {SUGGESTIONS.map((suggestion) => (
        <button
          key={suggestion.label}
          onClick={() => onSelect(suggestion.prompt)}
          disabled={disabled}
          className="px-3 py-1.5 text-xs font-medium rounded-full bg-silver/20 text-slate hover:bg-azure/10 hover:text-azure transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {suggestion.label}
        </button>
      ))}
    </div>
  );
}
