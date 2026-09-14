"use client";

import { motion } from "motion/react";
import { CursorArrowRaysIcon, PaperAirplaneIcon } from "@heroicons/react/24/solid";

/**
 * The fake Blot, side by side: a panel of templates and a chat beside it.
 *
 * It is a miniature, not the real components: mounting CreativesPanel and the
 * composer inside a modal would give the demo live data, live hooks and a
 * live send button, when the point is that it behaves identically for
 * everybody.
 *
 * The layout mirrors the real split, which is the fidelity that matters:
 * panel on the left, chat on the right, at the same even split the workspace
 * uses, so the owner is taught where to actually look.
 */
export default function DemoStage({ stage, typed }) {
  const attached = ["attached", "typing", "send", "generating", "result"].includes(stage.id);
  const sent = ["generating", "result"].includes(stage.id);

  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-slate/20 bg-sand">
      <div className="flex h-full">
        {/* The panel half */}
        <div className="flex w-1/2 flex-col gap-1.5 border-r border-slate/15 bg-paper p-2.5">
          <p className="text-[9px] font-semibold text-slate">Ad templates</p>
          <div className="grid flex-1 grid-cols-2 gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`relative rounded-md border transition-colors ${
                  i === 0 && stage.id !== "idle"
                    ? "border-plum bg-plum/10"
                    : "border-slate/20 bg-sand"
                }`}
              >
                {i === 0 && stage.id !== "idle" && (
                  <span className="absolute inset-x-0 bottom-0 rounded-b-md bg-plum/85 px-1 py-0.5 text-center text-[7px] font-medium text-on-plum">
                    Copy this template
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* The chat half */}
        <div className="flex w-1/2 flex-col p-2.5">
          <div className="flex-1 space-y-1.5 overflow-hidden">
            {sent && (
              <div className="ml-auto w-[85%] rounded-lg rounded-br-none bg-raised px-2 py-1 text-[8px] leading-snug text-ink">
                {typed}
              </div>
            )}
            {stage.generating && (
              <div className="flex items-center gap-1.5 text-[8px] text-slate">
                <span className="h-2 w-2 shrink-0 animate-spin rounded-full border border-slate/40 border-t-transparent" />
                Building your ad
              </div>
            )}
            {stage.result && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="space-y-1"
              >
                <p className="text-[8px] text-slate">Here it is with your product.</p>
                {/* A frame, not a fake ad: a plausible-looking generated image
                    would be a picture of a result this account has not got. */}
                <div className="grid h-16 w-16 place-items-center rounded-md border border-plum/40 bg-plum/10 text-[7px] font-medium text-plum">
                  Your ad
                </div>
              </motion.div>
            )}
          </div>

          {/* The composer */}
          <div className="rounded-lg border border-slate/25 bg-paper p-1.5">
            {attached && !sent && (
              <span className="mb-1 inline-flex items-center gap-1 rounded border border-plum/40 bg-plum/10 px-1 py-0.5 text-[7px] font-medium text-plum">
                Template attached
              </span>
            )}
            <div className="flex items-end gap-1">
              <p className="min-h-[10px] flex-1 text-[8px] leading-snug text-ink">
                {sent ? "" : typed}
                {stage.id === "typing" && (
                  <span className="ml-px inline-block h-[8px] w-px animate-pulse bg-ink align-middle" />
                )}
              </p>
              <span className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded bg-plum">
                <PaperAirplaneIcon className="h-2 w-2 text-on-plum" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* The cursor is the narrator: without it the boxes just change on their
          own and it reads as a slideshow rather than somebody using the
          product. It animates between positions rather than jumping, since
          the travel is what reads as a hand moving. */}
      {stage.cursor && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute z-10"
          initial={false}
          animate={{
            left: `${stage.cursor.x}%`,
            top: `${stage.cursor.y}%`,
            scale: stage.clicking ? 0.82 : 1,
          }}
          transition={{ duration: 0.55, ease: [0.4, 0, 0.2, 1] }}
        >
          <CursorArrowRaysIcon className="h-4 w-4 text-ink drop-shadow" />
          {stage.clicking && (
            <motion.span
              className="absolute -left-1 -top-1 h-6 w-6 rounded-full border border-plum"
              initial={{ opacity: 0.7, scale: 0.4 }}
              animate={{ opacity: 0, scale: 1.3 }}
              transition={{ duration: 0.5 }}
            />
          )}
        </motion.span>
      )}
    </div>
  );
}
