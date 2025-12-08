"use client";

import { useState, useRef } from "react";
import { ChevronDownIcon, ArrowUpIcon } from "@heroicons/react/24/outline";
import PopoverButton from "../components/PopoverButton";
import ChatAnimation from "./ChatAnimation";
import ChatInput from "./ChatInput";

/**
 * ChatDemo - Main chat interface component
 * Orchestrates animation mode and user input mode
 */
export default function ChatDemo({ onOpenWaitlist }) {
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [activePopover, setActivePopover] = useState(null);
  const chatBubbleRef = useRef(null);

  const handleClick = () => {
    setIsUserTyping(true);
  };

  const handleBlur = () => {
    setIsUserTyping(false);
  };

  const handleSubmitClick = () => {
    onOpenWaitlist();
  };

  const togglePopover = (type) => {
    setActivePopover(activePopover === type ? null : type);
  };

  return (
    <section className="pb-20 px-6">
      <div className="max-w-3xl mx-auto">
        <div
          ref={chatBubbleRef}
          className="chat-bubble bg-ink px-6 pt-4 pb-3 flex flex-col border border-slate relative"
        >
          {/* Input area */}
          <div onClick={handleClick} className="cursor-text min-h-[96px] md:min-h-[56px]">
            {isUserTyping ? (
              <ChatInput
                containerRef={chatBubbleRef}
                onOpenWaitlist={onOpenWaitlist}
                onBlur={handleBlur}
              />
            ) : (
              <ChatAnimation
                containerRef={chatBubbleRef}
                isActive={!isUserTyping}
              />
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between mt-8">
            <div className="flex items-center gap-2">
              <PopoverButton
                type="attach"
                icon="@"
                label="Attach"
                activePopover={activePopover}
                onToggle={togglePopover}
              />
              <PopoverButton
                type="branding"
                icon="#"
                label="Branding"
                activePopover={activePopover}
                onToggle={togglePopover}
              />
            </div>

            <div className="flex items-center gap-2">
              <PopoverButton
                type="model"
                label="Model"
                icon={<ChevronDownIcon className="w-4 h-4" />}
                iconPosition="right"
                activePopover={activePopover}
                onToggle={togglePopover}
              />
              <button
                onClick={handleSubmitClick}
                className="flex items-center justify-center w-9 h-9 rounded-full bg-paper text-ink transition-opacity hover:opacity-90"
                aria-label="Submit"
              >
                <ArrowUpIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        .chat-bubble {
          border-radius: 12px 12px 12px 0;
        }
      `}</style>
    </section>
  );
}
