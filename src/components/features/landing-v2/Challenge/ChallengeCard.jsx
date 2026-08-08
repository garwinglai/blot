"use client";

import { motion, AnimatePresence } from "motion/react";
import { ChevronUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { CHALLENGE } from "@/content/landing-v2";
import ChallengeCountdown from "./ChallengeCountdown";

const { widget } = CHALLENGE;

/**
 * The floating offer. One card in two states, never two components swapping:
 * the bar is always mounted, and the body opens and closes underneath it on a
 * pure height wipe. Nothing fades, so nothing flickers.
 *
 * The bar is solid plum. A white pill on a cream page was too quiet to do the
 * one job this has, which is to be noticed.
 *
 * `onDismiss` and `onOpenPlans` are in-app extras. On the landing page the offer
 * is the pitch and stays put; over someone's workspace it has to be closable,
 * and a signed-in reader can go straight to the plans.
 *
 * `expiresAt` likewise only exists in the app, where there's an account to count
 * a real deadline for. Anonymous readers get the "limited time" pill instead —
 * saying a truthful vague thing beats inventing a clock.
 */
export default function ChallengeCard({
  isExpanded,
  onToggle,
  onDetails,
  onDismiss,
  onOpenPlans,
  expiresAt,
}) {
  // Two widths, because the two surfaces carry different bars. In the app the
  // row is title + countdown + chevron + close; on the landing page it's just
  // title + chevron. One width can't serve both — sized for the app it leaves a
  // lake of empty plum on the landing page, sized for the landing page the app
  // wraps to two lines. Both literals are written out so Tailwind emits them.
  const roomy = !!expiresAt || !!onDismiss;
  const width = roomy
    ? "w-[min(28rem,calc(100vw-3rem))]"
    : "w-[min(21rem,calc(100vw-3rem))]";

  return (
    <div
      className={`${width} overflow-hidden rounded-2xl border border-plum/30 bg-card shadow-[0_10px_40px_rgba(42,42,46,0.18)]`}
    >
      <div className="flex items-stretch bg-plum text-cream">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? widget.collapseLabel : widget.expandLabel}
          className="flex flex-1 items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold transition-colors duration-200 hover:bg-plum/90"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-apricot" />
          {/* nowrap so the title can never break to a second line — the width
              above is sized to hold it plus whatever else this surface shows. */}
          <span className="flex-1 whitespace-nowrap">{widget.bar}</span>
          <ChallengeCountdown
            expiresAt={expiresAt}
            className="shrink-0 whitespace-nowrap rounded-full bg-cream/20 px-2 py-0.5 text-xs font-semibold tabular-nums"
          />
          <ChevronUpIcon
            className={`h-4 w-4 shrink-0 transition-transform duration-300 ease-out motion-reduce:transition-none ${
              isExpanded ? "rotate-180" : ""
            }`}
          />
        </button>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={widget.dismissLabel}
            className="shrink-0 px-3 transition-colors duration-200 hover:bg-plum/90"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {isExpanded ? (
          <motion.div
            key="body"
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-3.5">
              {/* Anonymous readers only: with a real countdown on the bar above,
                  this would be the same claim twice and the vaguer of the two. */}
              {!expiresAt ? (
                <p className="mb-2.5">
                  <span className="inline-flex rounded-full bg-apricot/15 px-2.5 py-0.5 text-xs font-semibold text-apricot-deep">
                    {widget.limitedPill}
                  </span>
                </p>
              ) : null}
              <p className="text-sm leading-relaxed text-slate">{widget.body}</p>
              {onOpenPlans ? (
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="mt-3.5 w-full rounded-lg bg-coal px-4 py-2.5 text-sm font-medium text-cream transition-opacity duration-200 hover:opacity-90"
                >
                  {widget.plansCta}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onDetails}
                className={
                  onOpenPlans
                    ? "mt-2 w-full rounded-lg border border-ink/15 px-4 py-2.5 text-sm font-medium text-ink transition-colors duration-200 hover:bg-ink/5"
                    : "mt-3.5 w-full rounded-lg bg-coal px-4 py-2.5 text-sm font-medium text-cream transition-opacity duration-200 hover:opacity-90"
                }
              >
                {widget.cta}
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
