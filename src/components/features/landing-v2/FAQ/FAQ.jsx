"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { FAQS_V2 } from "@/content/landing-v2";
import { REFUND_MAX_USED_PCT, REFUND_WINDOW_DAYS } from "@/lib/billing/refundPolicy";
import { CTAV2 } from "../CTA";
import HighlightText from "../HighlightText";


function ShimmerDivider({ delay, duration }) {
  return (
    <div className="h-px w-full bg-grape/30 relative overflow-hidden">
      <div
        className="absolute inset-y-0 left-0 bg-apricot animate-faq-shimmer"
        style={{ animationDelay: `${delay}s`, animationDuration: `${duration}s` }}
      />
    </div>
  );
}

function FAQItem({ number, question, answer, bullets, pricingLink, onOpenPricing, shimmer, isLast }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full py-5 flex items-center justify-between text-left group"
      >
        <span className="text-ink font-medium group-hover:text-slate transition-colors">
          <span className="font-bold mr-2">{number}</span>
          {question}
        </span>
        <ChevronDownIcon
          className={`w-5 h-5 text-slate shrink-0 ml-4 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      <div
        className={`overflow-hidden transition-all duration-200 ${
          isOpen ? "max-h-96 pb-5" : "max-h-0"
        }`}
      >
        <p className="text-slate text-sm leading-relaxed">
          <HighlightText
            // ⚠️ THE REFUND NUMBERS COME FROM THE MODULE THAT ENFORCES THEM.
            // Typing "10%" here would be a public policy claim with nothing
            // holding it to the check the cancel flow actually runs.
            // ⚠️ THE {signup} TOKEN AND ITS ACCENT ARE GONE BECAUSE THE COPY
            // STOPPED USING THEM. The answer used to quote a credit grant; it
            // now says "free for 7 days". A .replace for a token no answer
            // contains is a no-op, and an accent naming a phrase that cannot
            // match silently highlights nothing — both looked like working code.
            text={answer
              .replace("{refundPct}", `${Math.round(REFUND_MAX_USED_PCT * 100)}%`)
              .replace("{refundDays}", String(REFUND_WINDOW_DAYS))}
            accent="free for 7 days"
          />
          {pricingLink && onOpenPricing && (
            <>
              {" "}
              <button
                type="button"
                onClick={onOpenPricing}
                className="text-grape font-medium underline underline-offset-2 hover:text-ink transition-colors"
              >
                See pricing
              </button>
            </>
          )}
        </p>
        {bullets && (
          <ul className="mt-2.5 space-y-1.5">
            {bullets.map((b, i) => (
              <li key={i} className="flex gap-2 text-slate text-sm leading-relaxed">
                <span className="text-grape select-none">•</span>
                <span>
                  <span className="text-ink font-medium">{b.lead}</span> {b.text}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {!isLast && <ShimmerDivider delay={shimmer.delay} duration={shimmer.duration} />}
    </div>
  );
}

function FAQList({ onOpenPricing }) {
  return (
    <div className="relative p-6 rounded-2xl border border-silver/30">
      {/* ⚠️ THE IN-CARD LABEL WENT WHEN THE SECTION GOT A TITLE. It read
          "Questions? We've got answers." directly under a heading that says
          "Common questions" — the same sentence twice, once as a heading and
          once as a smaller heading. mb-8 moved onto the list to keep the spacing
          the label used to hold open. */}

      <div>
        {FAQS_V2.map((faq, i) => (
          <FAQItem
            key={faq.question}
            number={String(i + 1).padStart(2, "0")}
            question={faq.question}
            answer={faq.answer}
            bullets={faq.bullets}
            pricingLink={faq.pricingLink}
            onOpenPricing={onOpenPricing}
            shimmer={faq.shimmer}
            isLast={i === FAQS_V2.length - 1}
          />
        ))}
      </div>
    </div>
  );
}

export default function FAQV2({ onOpenPricing, onOpenSignup, onOpenContact }) {
  return (
    <section className="pt-16 pb-8 px-6">
      <div className="max-w-5xl mx-auto">
        {/* Same size and weight as "Simple Pricing" directly below it — the two
            sections now sit together, and a section title that changed scale
            between them would read as two different pages. */}
        <h2 className="mb-10 text-center text-3xl font-semibold tracking-[-0.02em] text-ink md:mb-12 md:text-4xl">
          Common questions
        </h2>
        {/* ⚠️ ONE ORDER AT EVERY WIDTH NOW: heading, questions, then the ask.
            The phone used to flip it — `order-1`/`order-2` put the CTA above the
            list — on the reasoning that stacking buries the button under every
            question, so a reader who is already convinced has to scroll the
            whole list to find it.

            That reasoning had the reader backwards. Nobody arrives at a section
            titled "Common questions" already convinced; they arrive with the
            question. Leading with the ask interrupts them to sell before they
            have read the thing they scrolled here for, and the button is not
            lost by being last — it is the answer to the list, which is exactly
            the position an ask should hold. A reader who needs it sooner has
            passed three other signup controls to get here.

            Desktop is unchanged: FAQ left, CTA right, which is what the DOM
            order already gives. So the flip is simply gone rather than
            re-expressed as a different pair of order classes. */}
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <div>
            <FAQList onOpenPricing={onOpenPricing} />
          </div>
          <div>
            <CTAV2 onOpenSignup={onOpenSignup} onOpenContact={onOpenContact} />
          </div>
        </div>
      </div>
    </section>
  );
}
