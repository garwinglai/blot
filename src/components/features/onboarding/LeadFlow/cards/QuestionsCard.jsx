"use client";

import { SCRIPT } from "@/content/onboardingScript";

/**
 * The curated questions. This is what replaced the model.
 *
 * ⚠️ FOUR QUESTIONS WE WROTE THE ANSWERS TO, NOT A TEXT BOX. A free-text box on
 * an unauthenticated page is a model endpoint anyone can point a script at, and
 * the visitor who wonders "what can this thing actually do" is answered just as
 * well by a written paragraph as by a generated one — better, because we can
 * make sure it is true. See docs/ONBOARDING-FIRST-PLAN.md §3.
 *
 * ⚠️ AN ASKED QUESTION LEAVES THE CARD. The reducer filters it out, so the list
 * shrinks as they work through it. A card that keeps offering a question they
 * just had answered reads as a loop rather than as a conversation.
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
