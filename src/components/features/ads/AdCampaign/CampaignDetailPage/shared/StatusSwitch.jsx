"use client";

import { Toggle } from "@/components/ui";
import { isSwitchedOn } from "./entityStatusMessage";

/**
 * The on/off switch for one ad set or one ad, with the word for where it is.
 *
 * ⚠️ IT SAYS "ON" OR "OFF" AND NOTHING ELSE. This column used to print Meta's
 * delivery vocabulary next to the toggle — "Paused", "Campaign Paused", "Ad Set
 * Paused" — which put a word saying paused beside a switch sitting in the on
 * position, on the same row, meaning two different things. The switch answers
 * one question (is this turned on) and answers it in one word. Why something
 * that is on isn't spending is a different question, and the row's health note
 * and the campaign's own status are where that gets answered.
 *
 * Read-only (no `onToggle`) still renders the word, so a surface without write
 * access shows the same fact without a dead control.
 */
export default function StatusSwitch({ entity, onToggle, pendingOn, busy = false }) {
  // What the OWNER set, not what Meta is doing — see isSwitchedOn. Mid-change it
  // shows the position that was asked for, until Meta's answer replaces it.
  const on = pendingOn !== undefined ? pendingOn : isSwitchedOn(entity);
  const word = on ? "On" : "Off";

  if (!onToggle) {
    return <span className={`text-xs ${on ? "text-ink" : "text-slate"}`}>{word}</span>;
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      {/* Small on purpose. One of these sits in every row, and at the default
          size the switch made its column wider than the one word it carries. */}
      <Toggle
        size="sm"
        checked={on}
        busy={busy}
        onChange={(next) => onToggle(entity.id, next)}
        label={on ? `Turn off ${entity.name}` : `Turn on ${entity.name}`}
      />
      <span className={`text-xs ${on ? "text-ink" : "text-slate"}`}>{word}</span>
    </span>
  );
}
