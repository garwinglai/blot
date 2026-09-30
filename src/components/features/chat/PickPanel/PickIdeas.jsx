"use client";

import { useState } from "react";

/**
 * The bottom of the flat picker's list (owner call 2026-09-29): an idea of the owner's own
 * joins the list checked, to be written up at the build.
 */
export default function PickIdeas({ onAdd, disabled = false }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const idea = draft.trim();
    if (!idea) return;
    onAdd(idea);
    setDraft("");
  };
  return (
    <form className="flex items-center gap-2 px-4 pt-2 pb-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <label htmlFor="pick-own-idea" className="sr-only">An idea of your own</label>
      <input
        id="pick-own-idea"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Add your own idea"
        maxLength={300}
        disabled={disabled}
        className="min-w-0 flex-1 rounded-lg border border-silver bg-transparent px-3 py-1.5 text-[13px] text-ink placeholder:text-slate focus:border-plum focus:outline-none"
      />
      <button
        type="submit"
        disabled={disabled || !draft.trim()}
        className="rounded-lg border border-silver px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:border-plum disabled:opacity-40"
      >
        Add
      </button>
    </form>
  );
}
