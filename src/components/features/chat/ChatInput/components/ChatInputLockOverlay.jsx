"use client";

import { BlotLockMark } from "@/components/ui";

/**
 * What the composer says while the welcome tutorial still has it shut.
 *
 * ⚠️ Covers the controls but leaves the glow alone. The rainbow ring paints on a
 * layer outside this box (in ChatInput), so the composer still reads as the live
 * thing the walkthrough is heading toward rather than as a disabled form.
 *
 * On the last step this becomes the unlock button, so the click that ends the
 * tutorial happens right where the owner is about to start typing.
 *
 * ⚠️ The extra ring only paints its overhang. It sits under this overlay (z-10 vs
 * z-20) and `inset: -3px` past the composer's edge, so the covered middle stays
 * hidden and what shows is a halo, the same signal the rail and the task rows
 * use. In front of the overlay it would wash the whole box.
 *
 * Not `aria-hidden`. This is the only explanation on screen for why the composer
 * does not work, so a screen reader has to get it too. The textarea underneath
 * carries its own `disabled`.
 */
export default function ChatInputLockOverlay({ label, onUnlock }) {
  const ready = typeof onUnlock === "function";
  const Tag = ready ? "button" : "div";

  return (
    <>
      {ready && <span className="tutorial-glow-ring z-10" aria-hidden="true" />}
      <Tag
        {...(ready ? { type: "button", onClick: onUnlock } : { role: "note" })}
        className={`absolute inset-0 z-20 flex items-center justify-center gap-2.5
          rounded-[12px_12px_12px_0] px-6 backdrop-blur-[2px] transition-colors ${
            ready
              ? "cursor-pointer bg-coal/80 hover:bg-coal/70"
              : "cursor-not-allowed bg-coal/85"
          }`}
      >
        {/* The same mark the left nav's lock uses, so the two overlays read as one
            gate rather than two unrelated failures. `onDark` because this panel is
            bg-coal in BOTH themes — see BlotLockMark. */}
        <BlotLockMark size={22} onDark />
        <span className={`text-[13px] font-medium ${ready ? "text-cream" : "text-cream/85"}`}>
          {label}
        </span>
      </Tag>
    </>
  );
}
