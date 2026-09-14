"use client";

import { SCRIPT } from "@/content/onboardingScript";

/**
 * The curated questions, with answers we wrote.
 *
 * ⚠️ Fixed questions, not a text box. A free-text box on an unauthenticated page
 * is a model endpoint anyone can script against.
 *
 * An asked question is filtered out upstream (leadScript.js), so the list shrinks
 * rather than reading as a loop.
 */
export default function QuestionsCard({ items, onAsk, busy }) {
  if (!items?.length) return null;

  return (
    <div className="mt-2">
      <p className="text-xs text-slate">{SCRIPT.questions.prompt}</p>
      <div className="mt-2 flex flex-col items-start gap-1.5">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onAsk(item.id)}
            disabled={busy}
            className="rounded-md border border-silver/40 px-3 py-1.5 text-left text-sm text-ink transition-colors hover:bg-ink/5 disabled:opacity-50"
          >
            {item.q}
          </button>
        ))}
      </div>
    </div>
  );
}
