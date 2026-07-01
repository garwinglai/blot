"use client";

import { useState, useRef, useEffect } from "react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { HERO_V2 } from "@/content/landing-v2";
import PopoverButton from "./PopoverButton";
import ChatAnimation from "./ChatAnimation";
import ChatInput from "./ChatInput";

export default function ChatDemoV2({ onOpenWaitlist }) {
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [activePopover, setActivePopover] = useState(null);
  const chatBubbleRef = useRef(null);
  const popoverRowRef = useRef(null);

  const handleClick = () => setIsUserTyping(true);
  const handleBlur = () => setIsUserTyping(false);
  const handleSubmitClick = () => onOpenWaitlist?.();
  const togglePopover = (type) => {
    setActivePopover(activePopover === type ? null : type);
  };

  useEffect(() => {
    if (!activePopover) return;
    const onMouseDown = (e) => {
      if (popoverRowRef.current && !popoverRowRef.current.contains(e.target)) {
        setActivePopover(null);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [activePopover]);

  return (
    <section className="pb-10 px-6">
      <div className="max-w-3xl mx-auto">
        <div
          ref={chatBubbleRef}
          className="chat-bubble bg-coal px-6 pt-4 pb-3 flex flex-col border border-slate relative shadow-xl shadow-ink/10"
        >
          <div onClick={handleClick} className="cursor-text min-h-[56px] md:min-h-[40px]">
            {isUserTyping ? (
              <ChatInput
                containerRef={chatBubbleRef}
                onSubmit={handleSubmitClick}
                onBlur={handleBlur}
              />
            ) : (
              <ChatAnimation containerRef={chatBubbleRef} isActive={!isUserTyping} />
            )}
          </div>

          <div className="flex items-center justify-between mt-5">
            <div ref={popoverRowRef} className="flex items-center gap-2">
              <PopoverButton
                type="product"
                icon="@"
                label="Products"
                activePopover={activePopover}
                onToggle={togglePopover}
              />
              <PopoverButton
                type="asset"
                icon="#"
                label="Assets"
                activePopover={activePopover}
                onToggle={togglePopover}
              />
            </div>

            <button
              onClick={handleSubmitClick}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-paper text-ink transition-opacity hover:opacity-90"
              aria-label="Submit"
            >
              <ArrowUpIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        <p className="mt-4 text-center text-xs md:text-sm text-slate">
          {HERO_V2.assurance}
        </p>
      </div>

      <style jsx>{`
        .chat-bubble {
          border-radius: 12px 12px 12px 0;
        }
      `}</style>
    </section>
  );
}
