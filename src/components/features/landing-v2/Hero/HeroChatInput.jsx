"use client";

import { useState, useEffect, useRef } from "react";
import { ArrowUpIcon } from "@heroicons/react/24/solid";
import { SparklesIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import ProductHintButton from "@/components/features/chat/ChatInput/controls/ProductHintButton";
import AssetHintButton from "@/components/features/chat/ChatInput/controls/AssetHintButton";
import PlanCampaignButton from "@/components/features/chat/ChatInput/controls/PlanCampaignButton";

// Landing-safe replica of the /home chat composer: same dark coal surface,
// rotating gradient border, @ # Plan chips, AI Models pill, and circular send.
// The interactive product/asset/model wiring lives behind auth, so here every
// control routes to submit — type a question, hit send, and it carries into the
// real composer post-signup so the product starts on THEIR problem.
const ROTATING = [
  "plan a campaign for my store",
  "make an ad from my product photo",
  "find competitor ads that are working",
  "check how my ads are doing",
];

// Stash the typed question where the app's draft persistence picks it up: the
// chat composer restores a draft from the conversation-less "new" bucket on
// mount, so the first input post-signup shows their question pre-filled.
// sessionStorage survives the same-tab signup redirect.
function carryQuestionToChat(text) {
  try {
    sessionStorage.setItem(
      "blot:draft:new",
      JSON.stringify({ text, draftImages: [] })
    );
  } catch {}
}

// The masked border ring matches the platform input: the glow fills this layer,
// a content-box mask punches out the center so only the ~2px edge paints.
const RING_RADIUS = "12px 12px 12px 0";

export default function HeroChatInput({ onOpenSignup }) {
  const [value, setValue] = useState("");
  const [typed, setTyped] = useState("");
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState("typing");
  const inputRef = useRef(null);

  const isEmpty = value.length === 0;

  // Typewriter placeholder — only runs while the field is empty. Once the user
  // types, it freezes (no point animating behind their text).
  useEffect(() => {
    if (!isEmpty) return;
    const full = ROTATING[index];
    let t;
    if (phase === "typing") {
      if (typed.length < full.length) {
        t = setTimeout(() => setTyped(full.slice(0, typed.length + 1)), 45);
      } else {
        t = setTimeout(() => setPhase("deleting"), 1900);
      }
    } else if (typed.length > 0) {
      t = setTimeout(() => setTyped(full.slice(0, typed.length - 1)), 22);
    } else {
      setIndex((index + 1) % ROTATING.length);
      setPhase("typing");
    }
    return () => clearTimeout(t);
  }, [typed, phase, index, isEmpty]);

  const submit = () => {
    const q = value.trim();
    if (q) carryQuestionToChat(q);
    onOpenSignup();
  };

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div className="relative">
        <div
          className="absolute -inset-[1.5px] p-[2px] pointer-events-none"
          style={{
            borderRadius: RING_RADIUS,
            WebkitMask:
              "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        >
          <GlowEffect
            colors={GLOW_COLORS}
            mode="rotate"
            blur="none"
            duration={5}
            style={{ borderRadius: RING_RADIUS }}
          />
        </div>

        <div
          className="relative bg-coal border border-slate/50 px-6 pt-4 pb-3 shadow-xl shadow-ink/10"
          style={{ borderRadius: RING_RADIUS }}
        >
          <div className="relative">
            <textarea
              ref={inputRef}
              value={value}
              rows={1}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              aria-label="Ask Blot to do something"
              className="w-full bg-transparent text-[17px] leading-relaxed text-cream outline-none resize-none placeholder-transparent"
              autoComplete="off"
            />
            {isEmpty && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-[17px] text-slate"
              >
                <span className="truncate">
                  Ask Blot to <span className="text-cream">{typed}</span>
                </span>
                <span className="ml-px inline-block w-px shrink-0 animate-pulse text-cream">
                  |
                </span>
              </span>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-cream">
              <ProductHintButton onClick={submit} />
              <AssetHintButton onClick={submit} />
              <PlanCampaignButton onStartPlanning={submit} />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={submit}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-slate/70 hover:text-slate transition-colors"
                aria-label="Choose AI models"
              >
                <SparklesIcon className="w-4 h-4 text-slate/60" />
                <span className="text-cream/90">AI Models</span>
                <ChevronDownIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={submit}
                aria-label="Ask Blot"
                className="flex items-center justify-center w-11 h-11 rounded-full bg-paper text-ink transition-all hover:opacity-90"
              >
                <ArrowUpIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
