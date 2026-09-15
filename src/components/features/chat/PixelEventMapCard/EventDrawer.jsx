"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { ChevronLeftIcon } from "@heroicons/react/20/solid";
import TargetPicker from "./TargetPicker";

/**
 * One event's answer, in a drawer that slides over the event list from the right.
 *
 * It opens inside the card rather than over the chat, so the question stays beside the
 * message that asked it. Back, Escape and a tap on the list behind it all return to the
 * list, and focus moves into the drawer so a keyboard lands on the choices.
 */
export default function EventDrawer({ event, value, onPick, onClose, transition }) {
  const back = useRef(null);
  useEffect(() => { back.current?.focus({ preventScroll: true }); }, []);

  return (
    <motion.div
      role="dialog"
      aria-label={`What ${event.name} means`}
      className="absolute inset-y-0 right-0 flex w-full max-w-[26rem] flex-col border-l border-ink/10 bg-paper shadow-[-12px_0_24px_-16px_rgba(15,23,42,0.35)]"
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={transition}
      onKeyDown={(ev) => {
        if (ev.key !== "Escape") return;
        ev.stopPropagation();
        onClose();
      }}
    >
      <div className="flex items-center gap-1.5 border-b border-ink/10 px-2 py-2">
        <button
          ref={back}
          type="button"
          onClick={onClose}
          aria-label="Back to events"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate transition-colors hover:bg-ink/5 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-plum/50"
        >
          <ChevronLeftIcon aria-hidden="true" className="h-5 w-5" />
        </button>
        <p className="min-w-0 truncate text-[12px] text-slate">
          When does <span className="font-mono text-ink">{event.name}</span> happen?
        </p>
      </div>
      <TargetPicker value={value} onPick={onPick} />
    </motion.div>
  );
}
