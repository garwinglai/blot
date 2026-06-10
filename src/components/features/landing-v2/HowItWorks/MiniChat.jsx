"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

const TYPE_MS = 36;
const AFTER_TYPE = 500;
const THINK_MS = 950;
const REPLY_TO_ACTION = 650;
const HOLD_MS = 3200;

// Animated single chat exchange for a How-it-works section: the user types a
// command, Blot replies, an action chip lands. Loops. Pairs the "tell" with the
// "show" (the section's result visual) right next to it.
// Steps: 0 typing · 1 Blot thinking · 2 reply · 3 action
export default function MiniChat({ exchange }) {
  const { user, reply, action, cta } = exchange;
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState("");

  useEffect(() => {
    let t;
    if (step === 0) {
      if (typed.length < user.length) {
        t = setTimeout(() => setTyped(user.slice(0, typed.length + 1)), TYPE_MS);
      } else {
        t = setTimeout(() => setStep(1), AFTER_TYPE);
      }
    } else if (step === 1) {
      t = setTimeout(() => setStep(2), THINK_MS);
    } else if (step === 2) {
      t = setTimeout(() => setStep(3), REPLY_TO_ACTION);
    } else if (step === 3) {
      t = setTimeout(() => {
        setTyped("");
        setStep(0);
      }, HOLD_MS);
    }
    return () => clearTimeout(t);
  }, [step, typed, user]);

  return (
    <div className="w-full max-w-md rounded-xl border border-slate/15 bg-paper p-3.5 shadow-lg shadow-ink/5">
      {/* User command */}
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-coal px-3.5 py-2 text-[13px] text-cream">
          {typed}
          {step === 0 && <span className="ml-0.5 inline-block w-px animate-pulse">|</span>}
        </div>
      </div>

      {/* Blot reply */}
      <div className="mt-2.5 min-h-[84px]">
        <div
          className={`flex items-center gap-1.5 transition-opacity duration-300 ${
            step >= 1 ? "opacity-100" : "opacity-0"
          }`}
        >
          <Image src="/logo/primary.png" alt="Blot" width={16} height={16} className="h-3.5 w-3.5 object-contain" />
          <span className="text-xs font-semibold text-ink">Blot</span>
        </div>

        {step === 1 && <ThinkingDots />}

        {step >= 2 && <p className="mt-1 text-[13px] leading-snug text-ink/80">{reply}</p>}

        <div
          className={`mt-2 transition-all duration-300 ${
            step >= 3 ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
          }`}
        >
          <span className="inline-flex items-center gap-2 rounded-lg border border-slate/20 bg-slate/[0.04] px-2.5 py-1.5 text-[13px]">
            <span className="font-medium text-ink">{action}</span>
            <span className="text-slate/40">·</span>
            <span className="inline-flex items-center gap-1 font-medium text-plum">
              {cta}
              <ArrowRightIcon className="h-3 w-3" />
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

function ThinkingDots() {
  return (
    <span className="mt-2 inline-flex gap-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate/50"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}
