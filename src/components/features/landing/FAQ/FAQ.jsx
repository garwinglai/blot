"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { CONFIG } from "@/content";

// FAQ data with staggered animation timings for organic feel
const FAQS = [
  {
    question: "When does Blot launch?",
    answer: `${CONFIG.phase} opens ${CONFIG.launchDate}, with new features rolling out shortly after. We'll run ${CONFIG.phase} through ${CONFIG.fullLaunchDate}, when the full platform officially launches. Join the waitlist to be first in.`,
    shimmer: { delay: 0, duration: 8 },
  },
  {
    question: "How much will it cost?",
    answer: `${CONFIG.phase} is completely free — our thank you for helping us test and improve. Pricing for the full release will be available closer to ${CONFIG.fullLaunchDate}.`,
    shimmer: { delay: 2.5, duration: 6 },
  },
  {
    question: "What integrations do you support?",
    answer:
      "We currently integrate with Google Ads, Meta Ads, Twitter for social posts, LinkedIn for lead scraping, and Figma for importing brand assets. You don't need all of them — you don't even need existing ad accounts, we can help you set those up. More integrations coming soon.",
    shimmer: { delay: 5.2, duration: 9 },
  },
  {
    question: "Who is Blot for?",
    answer:
      "Everyone! Growing is hard, Blot isn't. Whether you're a small business looking for new customers, a local shop wanting to run local campaigns, or a startup founder who needs marketing but can't dedicate time to it — Blot adapts to you.",
    shimmer: { delay: 1.8, duration: 7 },
  },
];

// Animated border edge configurations (clockwise from top)
const BORDER_EDGES = [
  {
    position: "top-0 left-0 right-0 h-px",
    animation: "animate-faq-shimmer",
    delay: 0,
    duration: 7,
  },
  {
    position: "top-0 right-0 bottom-0 w-px",
    animation: "animate-faq-shimmer-vertical",
    delay: 1.5,
    duration: 8,
  },
  {
    position: "bottom-0 left-0 right-0 h-px",
    animation: "animate-faq-shimmer-reverse",
    delay: 3,
    duration: 6,
  },
  {
    position: "top-0 left-0 bottom-0 w-px",
    animation: "animate-faq-shimmer-vertical-reverse",
    delay: 4.5,
    duration: 9,
  },
];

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

function FAQItem({ number, question, answer, shimmer, isLast }) {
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
        <p className="text-slate text-sm leading-relaxed">{answer}</p>
      </div>

      {!isLast && <ShimmerDivider delay={shimmer.delay} duration={shimmer.duration} />}
    </div>
  );
}

function AnimatedBorder() {
  return (
    <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
      <div className="absolute inset-0 border border-grape/40 rounded-2xl" />

      {BORDER_EDGES.map((edge, i) => (
        <div key={i} className={`absolute ${edge.position} bg-grape/40 overflow-hidden`}>
          <div
            className={`absolute inset-0 bg-apricot ${edge.animation}`}
            style={{ animationDelay: `${edge.delay}s`, animationDuration: `${edge.duration}s` }}
          />
        </div>
      ))}
    </div>
  );
}

function FAQList() {
  return (
    <div className="relative p-6 rounded-2xl border border-silver/30">
      <h2 className="text-sm text-slate mb-8">Questions? We've got answers.</h2>

      <div>
        {FAQS.map((faq, i) => (
          <FAQItem
            key={faq.question}
            number={String(i + 1).padStart(2, "0")}
            question={faq.question}
            answer={faq.answer}
            shimmer={faq.shimmer}
            isLast={i === FAQS.length - 1}
          />
        ))}
      </div>
    </div>
  );
}

function FoundersNote() {
  return (
    <div className="relative p-6 rounded-2xl">
      <AnimatedBorder />

      <h2 className="text-xs text-slate mb-6 uppercase tracking-[0.2em]">A note from the team</h2>

      <div className="space-y-4 text-sm text-slate leading-relaxed">
        <p>We're building Blot to help people achieve their dreams.</p>

        <p>
          Growth and marketing shouldn't be the thing that holds you back — so we're here to handle
          it, while you get to focus on what you're building, making, or doing.
        </p>

        <p>
          We're also committed to supporting local artists and creatives, and the role they play in
          marketing, so will be working with them to bring their work into Blot and help them reach
          a wider audience.
        </p>

        <p>
          And we want to get this right, so we'd love to hear from you — don't hesitate to{" "}
          <a href={`mailto:${CONFIG.email}`} className="text-plum hover:underline">
            contact us
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export default function FAQ() {
  return (
    <section className="pt-16 pb-8 px-6">
      <div className="max-w-5xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <FAQList />
          <FoundersNote />
        </div>
      </div>
    </section>
  );
}
