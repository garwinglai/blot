"use client";

import { useState, useEffect } from "react";
import { ChevronDownIcon, ArrowUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import WaitlistModal from "./WaitlistModal";

// Constants
const PROMPTS = [
  "optimize my current Facebook ads...",
  "find me an email list for...",
  "create and post a...",
  "figure out what ads...",
  "write engaging social media posts...",
  "research my target market...",
  "create a content calendar for...",
  "generate ideas for my next...",
];

const TYPING_SPEED = 50;
const DELETING_SPEED = 25;
const PAUSE_DURATION = 2000;

const POPOVER_CONFIG = {
  attach: {
    title: "@ Assets",
    content: "Attach your own assets or ideas if you want, or let Blot generate them for you.\n\nYou can save a library of assets to reference or have Blot learn from, at any time.",
  },
  branding: {
    title: "# Brand",
    content: "Specify your branding, from colours to fonts to tone. You can then reference specific parts of this to focus on or ignore if you want, or Blot will automatically handle it all.",
  },
  model: {
    title: "Model",
    content: "Blot uses top AI models with thorough training on marketing and growth avenues. And we are currently developing in-house models for you to use, in the near future!",
  },
};

// Popover Component
function Popover({ type, onClose }) {
  const config = POPOVER_CONFIG[type];

  return (
    <div className="absolute bottom-full mb-2 left-0 bg-sketch/95 border border-sketch rounded-md shadow-lg p-4 w-64 z-10">
      <button
        onClick={onClose}
        className="absolute top-2 right-2 p-1 hover:bg-ink/10 rounded transition-colors"
        aria-label="Close"
      >
        <XMarkIcon className="w-4 h-4 text-ink" />
      </button>
      <h3 className="text-sm font-bold text-ink mb-2 pr-6">
        {config.title}
      </h3>
      <p className="text-sm text-ink whitespace-pre-line pr-6">
        {config.content}
      </p>
    </div>
  );
}

// PopoverButton Component
function PopoverButton({ type, icon, label, iconPosition = "left", activePopover, onToggle }) {
  const isActive = activePopover === type;

  return (
    <div className="relative">
      <button
        onClick={() => onToggle(type)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-sketch text-sketch text-sm transition-colors hover:border-plum hover:text-paper"
      >
        {iconPosition === "left" && <span>{icon}</span>}
        <span className="hidden sm:inline">{label}</span>
        {iconPosition === "right" && icon}
      </button>
      {isActive && (
        <Popover type={type} onClose={() => onToggle(null)} />
      )}
    </div>
  );
}

export default function ChatDemo() {
  const [currentPromptIndex, setCurrentPromptIndex] = useState(0);
  const [currentText, setCurrentText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [typingSpeed, setTypingSpeed] = useState(TYPING_SPEED);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [userInput, setUserInput] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activePopover, setActivePopover] = useState(null);

  // Typewriter effect
  useEffect(() => {
    if (isUserTyping) return;

    const currentPrompt = PROMPTS[currentPromptIndex];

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
          setCurrentPromptIndex((prevIndex) => (prevIndex + 1) % PROMPTS.length);
        }
      }
    };

    const timer = setTimeout(handleTyping, typingSpeed);
    return () => clearTimeout(timer);
  }, [currentText, isDeleting, currentPromptIndex, typingSpeed, isUserTyping]);

  // Event handlers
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
      setIsModalOpen(true);
    }
  };

  const handleSubmitClick = () => {
    if (userInput.trim() || !isUserTyping) {
      setIsModalOpen(true);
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

          {/* Bottom action buttons */}
          <div className="flex items-center justify-between mt-14">
            {/* Left side buttons */}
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

            {/* Right side buttons */}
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

      <WaitlistModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </section>
  );
}
