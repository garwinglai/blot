"use client";

import { motion, AnimatePresence } from "motion/react";
import { ChevronUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { CHALLENGE } from "@/content/landing-v2";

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
 */
export default function ChallengeCard({ isExpanded, onToggle, onDetails, onDismiss, onOpenPlans }) {
  return (
    // 24rem, not 21: the title has to sit on ONE line. At 21rem the label plus
    // the dot, chevron, and close button ran ~340px into a 336px box and wrapped.
    // The min() still lets it shrink on a phone, where wrapping is fine.
    <div className="w-[min(24rem,calc(100vw-3rem))] overflow-hidden rounded-2xl border border-plum/30 bg-card shadow-[0_10px_40px_rgba(42,42,46,0.18)]">
      <div className="flex items-stretch bg-plum text-cream">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? widget.collapseLabel : widget.expandLabel}
          className="flex flex-1 items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold transition-colors duration-200 hover:bg-plum/90"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-apricot" />
          <span className="flex-1">{widget.bar}</span>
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
