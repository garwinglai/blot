"use client";

import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";

/**
 * Custom short-answer questions beyond the standard contact fields.
 * Each is a plain label ("What's your budget?"); Meta renders it as a
 * short-answer box. Keeps the editor simple — no option/dropdown builder
 * until a real need shows up.
 */
export default function CustomQuestions({ questions, onChange }) {
  function update(i, label) {
    onChange(questions.map((q, idx) => (idx === i ? { ...q, label } : q)));
  }
  function remove(i) {
    onChange(questions.filter((_, idx) => idx !== i));
  }
  function add() {
    onChange([...questions, { label: "" }]);
  }

  return (
    <div>
      <span className="block text-[12px] font-medium text-ink mb-1.5">
        Your questions <span className="text-slate/50 font-normal">(optional)</span>
      </span>
      {questions.length > 0 && (
        <div className="space-y-2 mb-2">
          {questions.map((q, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                className="flex-1 text-[13px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
                value={q.label} placeholder="What's your timeline?"
                onChange={(e) => update(i, e.target.value)} />
              <button onClick={() => remove(i)} aria-label="Remove question"
                className="p-1.5 text-slate/60 hover:text-red-500 transition-colors">
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button onClick={add}
        className="inline-flex items-center gap-1 text-[12px] text-plum hover:text-plum/80 transition-colors">
        <PlusIcon className="w-3.5 h-3.5" /> Add a question
      </button>
    </div>
  );
}
