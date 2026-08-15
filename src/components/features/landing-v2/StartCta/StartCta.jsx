"use client";

import { ArrowRightIcon } from "@heroicons/react/24/solid";

/**
 * The one thing to do on this page. Rendered at the top and again at the bottom,
 * from one component so the two can't drift in label or shape.
 *
 * This replaced a URL field paired with a "Get Started" button. The field wasn't
 * a gate — it rode a cookie through signup to pre-answer onboarding step 1 — but
 * it asked the reader to compose an answer before they had agreed to anything,
 * and a field is a decision where a button is a step. Onboarding still asks for
 * the website; it just asks it after the signup, not before.
 *
 * The label names what the click produces, not the click ("Get Started" is true
 * of every button ever made). Saying "for free" here is a claim the product has
 * to honor: the onboarding paywall is skippable and the signup grant covers
 * roughly one campaign, so it does.
 */
export default function StartCta({ label, onClick, fullWidth = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-full bg-coal px-7 py-4 text-[15px] font-medium text-cream shadow-sm transition-all duration-200 hover:opacity-90 md:text-base ${
        fullWidth ? "w-full" : ""
      }`}
    >
      {label}
      <ArrowRightIcon className="h-4 w-4 shrink-0" />
    </button>
  );
}
