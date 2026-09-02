"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { MAX_KEYWORDS, normalizeKeyword, addKeyword } from "@/lib/ads/research/researchKeywords";

/**
 * Phrases the owner wants searched, in their own words.
 *
 * ⚠️ THE POINT IS THAT BLOT DOES NOT GET TO REWRITE THEM. Left alone, Blot picks
 * the search terms itself, and it is picking from a brand read rather than from
 * the thing the owner actually competes on — a live run spent all three rounds on
 * "Atlanta party backdrop rental", "Atlanta event backdrop rental" and "party
 * backdrop rental Atlanta". An owner who already knows the phrase their rivals
 * bid on can hand it over, and it is searched verbatim.
 *
 * ⚠️ OPTIONAL, AND IT HAS TO STAY THAT WAY. Knowing the right phrase is exactly
 * the expertise Blot is supposed to supply. This is for the owner who has it, not
 * a question put to the owner who does not.
 *
 * ⚠️ EACH KEYWORD IS A PAID SEARCH, WHICH IS WHERE THE CAP COMES FROM. Five is
 * already more rounds of searching than Blot does on its own.
 *
 * ⚠️ THE ADD BUTTON LIVES INSIDE THE FIELD AND ONLY ONCE THERE IS SOMETHING TO
 * ADD. A tag input that only commits on Enter loses the phrase of anyone who
 * types it and then clicks the run button — they never see it become a pill and
 * the run goes without it. A visible target is the fix; showing it over an empty
 * field would just be a dead control sitting there.
 */
export default function KeywordInput({ picked, onChange, disabled }) {
  const [text, setText] = useState("");

  const full = picked.length >= MAX_KEYWORDS;
  const pending = normalizeKeyword(text);

  const commit = () => {
    const next = addKeyword(picked, text);
    if (next === picked) return;
    onChange(next);
    setText("");
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
      return;
    }
    // Backspace on an empty box removes the last pill, the way every tag input does.
    if (e.key === "Backspace" && !text && picked.length) {
      onChange(picked.slice(0, -1));
    }
  };

  return (
    <div className="space-y-2">
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((k) => (
            <span
              key={k}
              className="inline-flex items-center gap-1 rounded-full bg-ink/[0.07] py-1 pl-2.5 pr-1 text-[12.5px] font-medium leading-none text-ink"
            >
              {k}
              <button
                type="button"
                onClick={() => onChange(picked.filter((p) => p !== k))}
                disabled={disabled}
                className="rounded-full p-0.5 text-slate transition-colors hover:text-ink"
                aria-label={`Remove ${k}`}
              >
                <XMarkIcon className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <input
          type="text"
          value={text}
          onChange={(e) => {
            // A trailing comma is the owner finishing a phrase, the same as Enter.
            if (e.target.value.endsWith(",")) {
              const next = addKeyword(picked, e.target.value);
              onChange(next);
              setText("");
              return;
            }
            setText(e.target.value);
          }}
          onKeyDown={onKeyDown}
          disabled={disabled || full}
          placeholder={full
            ? `That's ${MAX_KEYWORDS}, the most Blot will search at once`
            : "A phrase your rivals would advertise on"}
          className="w-full rounded-lg border border-slate/20 bg-transparent py-2 pl-3 pr-14 text-[13px] text-ink placeholder:text-slate/70 focus:border-slate/40 focus:outline-none disabled:opacity-50"
        />
        {pending && !full && (
          <button
            type="button"
            onClick={commit}
            disabled={disabled}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-ink px-2 py-1 text-[12px] font-medium text-paper transition-opacity hover:opacity-90"
          >
            Add
          </button>
        )}
      </div>
    </div>
  );
}
