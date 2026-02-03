"use client";

import { useState, useRef } from "react";
import Image from "next/image";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import AssetsHint from "./AssetsHint";
import TypewriterPrompts from "./TypewriterPrompts";

const MAX_TEXTAREA_HEIGHT_PX = 120;

export default function CampaignChat({ campaign }) {
  const [message, setMessage] = useState("");
  const textareaRef = useRef(null);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    // TODO: Integrate with chat API
    console.log("Send message:", message, "for campaign:", campaign.id);
    setMessage("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleChange = (e) => {
    setMessage(e.target.value);
    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, MAX_TEXTAREA_HEIGHT_PX)}px`;
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <div
      className="sticky top-8 h-[calc(100vh-8rem)] flex flex-col rounded-xl overflow-hidden bg-paper"
      style={{
        /* True: Cooler plum/grape, wider soft ellipse, gentle fade */
        background: "radial-gradient(ellipse 90% 80% at 50% 50%, color-mix(in srgb, var(--color-plum) 12%, var(--color-paper)) 0%, color-mix(in srgb, var(--color-grape) 10%, var(--color-paper)) 50%, var(--color-paper) 72%)",
      }}
    >
      {/* Edge vignette: fades edges to paper so no hard line at border */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: "radial-gradient(ellipse 72% 68% at 50% 50%, transparent 45%, var(--color-paper) 100%)",
        }}
      />
      {/* Subtle grain texture overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.03] mix-blend-overlay"
        style={{ backgroundImage: "url(/textures/grain.svg)" }}
      />
      <div className="relative flex-1 flex flex-col items-center justify-center p-6 min-h-0">
        <div className="flex flex-col items-center gap-3 mb-6">
          <Image
            src="/blottie/chart.png"
            alt=""
            width={48}
            height={48}
            className="opacity-80"
            unoptimized
          />
          <div className="text-center">
            <p className="text-[10px] uppercase tracking-widest text-slate/60 mb-1">
              Ask Blot
            </p>
            <p className="text-sm font-light text-ink/90 truncate max-w-[240px]">
              {campaign.name}
            </p>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="w-full max-w-sm">
          <div className="relative">
            <GlowEffect colors={GLOW_COLORS} mode="rotate" blur="medium" duration={5} className="rounded-tl-xl rounded-tr-xl rounded-br-xl" />
            <div className="relative bg-ink px-4 pt-3 pb-2 flex flex-col border border-slate/50 rounded-tl-xl rounded-tr-xl rounded-br-xl">
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0 relative">
                  <textarea
                    ref={textareaRef}
                    value={message}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    placeholder=""
                    rows={1}
                    className="w-full bg-transparent text-paper text-sm leading-normal outline-none placeholder:text-slate py-1.5 pl-2 pr-10 resize-none min-h-[2.25rem] overflow-y-auto"
                    style={{ maxHeight: MAX_TEXTAREA_HEIGHT_PX }}
                  />
                  {message === "" && (
                    <div
                      className="absolute inset-0 flex items-start pointer-events-none pt-1.5 pl-2 pr-10"
                      aria-hidden
                    >
                      <TypewriterPrompts />
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={!message.trim()}
                  className="flex items-center justify-center w-8 h-8 rounded-full bg-paper text-ink transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  aria-label="Send message"
                >
                  <ArrowUpIcon className="w-4 h-4" />
                </button>
              </div>
              <div className="flex justify-start mt-2">
                <AssetsHint />
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
