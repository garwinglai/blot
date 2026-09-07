"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SCRIPT } from "@/content/onboardingScript";

/**
 * The ten seconds between "Analyze my brand" and the split screen.
 *
 * ⚠️ IT REPLACES THE FORM RATHER THAN DECORATING IT. A spinner on a button
 * leaves a filled-in form sitting there doing nothing, and on the first screen a
 * stranger has ever seen, with a ten second wait, that reads as a page that
 * swallowed the click. Taking the form away and putting the work on screen makes
 * the wait the thing that is happening rather than the thing in the way.
 *
 * ⚠️ THE STEPS ARE REAL AND THE HOST IS PRINTED. Both are the same decision:
 * this audience already runs ads and can smell a progress bar with nothing
 * behind it. Seeing their own domain and a list of things Blot is actually doing
 * to it is what makes ten seconds feel like work instead of like a stall.
 *
 * ⚠️ IT HOLDS ON THE LAST STEP INSTEAD OF LOOPING. A list that starts over is a
 * clearer signal of "stuck" than a spinner, because it implies the first pass
 * achieved nothing. The identify call is usually done around step four, and the
 * rare slow one sits on "working out what business this is", which is true.
 *
 * ⚠️ NOTHING HERE CLAIMS TO KNOW HOW LONG IT WILL TAKE. There is no bar and no
 * percentage, because the only honest input would be an average we have not
 * measured. The dots are position in a list, not progress toward a deadline.
 */

/**
 * ⚠️ THE CADENCE IS DELIBERATELY SHORTER THAN THE WORK, AND THE LAST STATE
 * ABSORBS THE DIFFERENCE. Identify is a Firecrawl page plus a model call, and it
 * is genuinely variable because it depends on how fast somebody else's site
 * renders. No fixed pacing can land on that, so this does not try: it narrates
 * the real steps, then says plainly that it is still going. Stretching the steps
 * to fit an average would make a fast site crawl for no reason.
 *
 * ⚠️ THIS SCREEN IS OFTEN A FLASH NOW, AND IT IS STILL WORTH KEEPING. Two changes
 * took the common case from around ten seconds to about one: the scrape stopped
 * asking Firecrawl for a screenshot and an image sweep that nothing read (see
 * readBusinessIdentity), and /api/onboarding/prefetch runs the whole read while
 * the visitor is typing their email, so the click usually lands on an answer that
 * already exists. What is left is the slow tail — a visitor who submitted without
 * pausing, or a site that takes twenty seconds to render — and that tail is
 * exactly who this was written for.
 */
const STEP_MS = 2100;

export default function LookingForSite({ host }) {
  const steps = SCRIPT.looking;
  const [i, setI] = useState(0);
  const done = i >= steps.length - 1;

  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => setI((n) => n + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [i, done]);

  return (
    <div className="w-full max-w-md" role="status" aria-live="polite">
      {/* Their own address, first. It is the one thing on screen that proves
          this is about them and not a generic waiting room. */}
      {host && (
        <p className="mb-1.5 font-mono text-[12px] uppercase tracking-wide text-slate">{host}</p>
      )}

      <h1 className="text-[24px] font-bold leading-tight tracking-tight text-ink">
        Having a look around
      </h1>

      <div className="mt-6 flex min-h-12 items-start gap-2.5">
        {/* ⚠️ A SPINNER THAT NEVER STOPS, BECAUSE THE WORK NEVER STOPS WHILE THIS
            IS MOUNTED. The component unmounts the instant identify returns, so
            anything still on screen is by definition still running. Without it
            the final step was static text over a full row of lit dots, which
            reads as finished — and then the visitor waits at a screen that looks
            done. That was the reported bug. */}
        <span className="mt-1.5 h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-slate/40 border-t-transparent" />
        <AnimatePresence mode="wait">
          <motion.p
            key={i}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: [0.25, 0.1, 0.25, 1] }}
            className="text-[15px] leading-relaxed text-slate"
          >
            {steps[i]}
          </motion.p>
        </AnimatePresence>
      </div>

      {/* ⚠️ THE LAST DOT PULSES INSTEAD OF FILLING. Position in the list, not
          progress toward a time — and a row of solid dots is the picture of a
          finished job, which is exactly what this screen must not show while it
          is still working. */}
      <div className="mt-1 flex gap-1.5" aria-hidden="true">
        {steps.map((s, n) => (
          <motion.span
            key={s}
            animate={n === i ? { opacity: [1, 0.35, 1] } : { opacity: n < i ? 1 : 0.25 }}
            transition={n === i
              ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.3 }}
            className="h-1 w-6 rounded-full bg-ink"
          />
        ))}
      </div>

      {/* ⚠️ THE COPY CHANGES WHEN THE LIST RUNS OUT, rather than the screen going
          quiet. Some sites take twenty seconds to render, and the honest thing to
          say at that point is that it is taking a while — not to invent a sixth
          step, which would be a fake progress bar with extra words. */}
      <p className="mt-8 text-[13px] leading-relaxed text-slate">
        {done
          ? "Some sites take a little longer to open. The full read of your brand and your landing page starts as soon as this finishes."
          : "This takes a few seconds. The full read of your brand and your landing page starts on the next screen."}
      </p>
    </div>
  );
}
