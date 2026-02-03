"use client";

const PROMPTS = [
  "How can I improve this campaign's CTR?",
  "Is my budget being spent efficiently?",
  "What audience should I target next?",
];

export default function SuggestedPrompts({ onSelect }) {
  return (
    <div className="space-y-2 mt-4">
      {PROMPTS.map((prompt) => (
        <button
          key={prompt}
          onClick={() => onSelect(prompt)}
          className="block w-full text-left px-3 py-2 text-sm text-plum bg-plum/5 rounded-lg hover:bg-plum/10 transition-colors"
        >
          {prompt}
        </button>
      ))}
    </div>
  );
}
