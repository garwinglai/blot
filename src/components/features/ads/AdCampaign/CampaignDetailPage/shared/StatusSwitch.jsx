"use client";

import { OnOffSwitch } from "@/components/ui";
import { isSwitchedOn } from "./entityStatusMessage";

/**
 * The on/off switch for one ad set or one ad, with the word for where it is.
 *
 * It says "On" or "Off" and nothing else. Meta's delivery words ("Campaign
 * Paused") beside a switch in the on position contradict it. Why something that
 * is on isn't spending is answered by the row's health note.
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
    return <span className={`text-sm ${on ? "text-ink" : "text-slate"}`}>{word}</span>;
  }

  return (
    <OnOffSwitch
      on={on}
      busy={busy}
      onChange={(next) => onToggle(entity.id, next)}
      label={on ? `Turn off ${entity.name}` : `Turn on ${entity.name}`}
    />
  );
}
