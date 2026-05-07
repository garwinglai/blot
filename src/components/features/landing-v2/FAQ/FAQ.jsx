"use client";

import Image from "next/image";
import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { AnimatedBorder } from "@/components/ui";
import { CONFIG } from "@/content";
import { FAQS_V2, FOUNDER } from "@/content/landing-v2";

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

function FAQList() {
  return (
    <div className="relative p-6 rounded-2xl border border-silver/30">
      <h2 className="text-sm text-slate mb-8">Questions? We've got answers.</h2>

      <div>
        {FAQS_V2.map((faq, i) => (
          <FAQItem
            key={faq.question}
            number={String(i + 1).padStart(2, "0")}
            question={faq.question}
            answer={faq.answer}
            shimmer={faq.shimmer}
            isLast={i === FAQS_V2.length - 1}
          />
        ))}
      </div>
    </div>
  );
}

function FoundersNote() {
  return (
    <div className="relative p-6 rounded-2xl">
      <AnimatedBorder rounded="rounded-2xl" />

      <h2 className="text-xs text-slate mb-6 uppercase tracking-[0.2em]">
        A note from the founder
      </h2>

      <div className="space-y-4 text-sm text-slate leading-relaxed">
        <p>
          I used to run ads for my last company. Agencies wanted $3k+/month and
          wouldn&apos;t guarantee a thing. So I ran them myself.
        </p>

        <p>
          Weekends on YouTube. Twitter threads. ChatGPT explaining my numbers
          back to me. 40 clicks in Ads Manager every time I duplicated a winner.
        </p>

        <p>I had it down after a year. Then I built Blot to do it for me.</p>

        <p className="text-ink">
          The promise above isn&apos;t marketing copy. It&apos;s what I built
          for myself. Now my campaigns run on autopilot.
        </p>

        <p>
          I want to get this right. If something&apos;s broken about your ads
          setup, reach out and{" "}
          <a href={`mailto:${CONFIG.email}`} className="text-plum hover:underline">
            tell me
          </a>
          . I read every email.
        </p>
      </div>

      <div className="flex items-center gap-3 mt-6 pt-5 border-t border-slate/10">
        <div className="relative w-10 h-10 rounded-full overflow-hidden shrink-0">
          <Image src={FOUNDER.photo} alt={FOUNDER.name} fill className="object-cover" />
        </div>
        <div>
          <p className="text-sm font-medium text-ink">{FOUNDER.name}</p>
          <p className="text-xs text-slate">{FOUNDER.title}</p>
        </div>
      </div>
    </div>
  );
}

export default function FAQV2() {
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
