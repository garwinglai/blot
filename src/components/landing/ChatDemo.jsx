"use client";

import { useState, useEffect } from "react";
import { ChevronDownIcon, ArrowUpIcon } from "@heroicons/react/24/outline";
import PopoverButton from "./components/PopoverButton";
import { CHAT_PROMPTS, TYPING_CONFIG } from "./constants";

const { TYPING_SPEED, DELETING_SPEED, PAUSE_DURATION } = TYPING_CONFIG;

export default function ChatDemo({ onOpenWaitlist }) {
  const [currentPromptIndex, setCurrentPromptIndex] = useState(0);
  const [currentText, setCurrentText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [typingSpeed, setTypingSpeed] = useState(TYPING_SPEED);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [userInput, setUserInput] = useState("");
  const [activePopover, setActivePopover] = useState(null);

  // Typewriter effect
  useEffect(() => {
    if (isUserTyping) return;

    const currentPrompt = CHAT_PROMPTS[currentPromptIndex];

    const handleTyping = () => {
      if (!isDeleting) {
        if (currentText.length < currentPrompt.length) {
          setCurrentText(currentPrompt.substring(0, currentText.length + 1));
          setTypingSpeed(TYPING_SPEED);
        } else {
          setTimeout(() => setIsDeleting(true), PAUSE_DURATION);
        }
      } else {
        if (currentText.length > 0) {
          setCurrentText(currentPrompt.substring(0, currentText.length - 1));
          setTypingSpeed(DELETING_SPEED);
        } else {
          setIsDeleting(false);
          setCurrentPromptIndex((prevIndex) => (prevIndex + 1) % CHAT_PROMPTS.length);
        }
      }
    };

    const timer = setTimeout(handleTyping, typingSpeed);
    return () => clearTimeout(timer);
  }, [currentText, isDeleting, currentPromptIndex, typingSpeed, isUserTyping]);

  const handleClick = () => {
    setIsUserTyping(true);
    setCurrentText("");
    setUserInput("");
  };

  const handleInputChange = (e) => {
    setUserInput(e.target.value);
  };

  const handleBlur = () => {
    setIsUserTyping(false);
    setUserInput("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && userInput.trim()) {
      e.preventDefault();
      onOpenWaitlist();
    }
  };

  const handleSubmitClick = () => {
    if (userInput.trim() || !isUserTyping) {
      onOpenWaitlist();
    }
  };

  const togglePopover = (type) => {
    setActivePopover(activePopover === type ? null : type);
  };

  return (
    <section className="pb-20 px-6">
      <div className="max-w-3xl mx-auto">
        <div className="chat-bubble bg-ink px-6 pt-4 pb-3 flex flex-col border border-graphite">
          {/* Input area */}
          <div onClick={handleClick} className="cursor-text">
            {isUserTyping ? (
              <input
                type="text"
                value={userInput}
                onChange={handleInputChange}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                autoFocus
                className="w-full bg-transparent text-paper text-lg outline-none border-none"
                placeholder=""
              />
            ) : (
              <p className="text-sketch text-lg">
                Ask Blot to {currentText}
                <span className="animate-pulse">|</span>
              </p>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between mt-14">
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
