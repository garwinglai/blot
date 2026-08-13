"use client";

import StepAction from "./StepAction";
import { WELCOME_STEPS } from "./tourContent";

/**
 * The left column: how Blot works, in the order a new account meets it.
 *
 * The numbers are strung on a continuous rail so the eye has a line to follow
 * from step 1 to step 4 instead of four blocks it has to find in sequence. The
 * rail is drawn per-step (badge, then a line filling the rest of that step's
 * height) rather than as one absolute element behind them, so it stretches with
 * whatever each step's copy turns out to be.
 *
 * Spacing lives in each step's pb, NOT a flex gap on the parent, because a gap
 * would cut the rail into four disconnected pieces.
 */
export default function WelcomeSteps({ itemsById, onOpen }) {
  return (
    <div>
      <h2 className="text-[15px] font-semibold text-ink mb-4">How it works</h2>

      <div className="flex flex-col">
        {WELCOME_STEPS.map((step, i) => {
          const actions = step.items.map((a) => ({ ...a, item: itemsById[a.id] }));
          const stepDone = actions.every((a) => a.item?.completed);
          const isLast = i === WELCOME_STEPS.length - 1;

          return (
            <section key={step.n} className="flex gap-3.5">
              <div className="shrink-0 flex flex-col items-center">
                <span
                  className={`grid place-items-center w-6 h-6 rounded-full text-[12px] font-semibold border transition-colors ${
                    stepDone ? "bg-plum text-paper border-plum" : "text-slate border-slate/30"
                  }`}
                  aria-hidden="true"
                >
                  {step.n}
                </span>
                {!isLast && <span className="w-px flex-1 bg-slate/25 my-1.5" />}
              </div>

              <div className={`min-w-0 ${isLast ? "" : "pb-4"}`}>
                <h3 className="text-[14px] font-medium leading-tight text-ink mb-1">{step.title}</h3>
                <p className="text-[13px] leading-relaxed text-slate mb-2.5">{step.body}</p>
                <div className="flex flex-wrap gap-2">
                  {actions.map((a) => (
                    <StepAction
                      key={a.id}
                      label={a.label}
                      completed={!!a.item?.completed}
                      onClick={() => onOpen(a.item)}
                    />
                  ))}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
