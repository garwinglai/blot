"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUpIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { useMentions } from "./useMentions";
import MentionDropdown from "./MentionDropdown";

const GLOW_COLORS = ["#795da5", "#bba8cF", "#F4A798", "#795da5"];

const MENTION_HINTS = [
  {
    trigger: "@",
    label: "assets",
    tooltip: "Use @ to reference your uploaded assets",
  },
  {
    trigger: "#",
    label: "brand",
    tooltip: "Use # to include brand colors, voice, or typography",
  },
  {
    trigger: "/",
    label: "integrations",
    tooltip: "Use / to pull data from connected integrations",
  },
];

const MODELS = [
  {
    id: "splot-4.5",
    name: "Splot 4.5",
    note: "Custom built on Claude by Anthropic",
    available: true,
  },
  {
    id: "smudge-5",
    name: "Smudge 5",
    note: "In Development",
    available: false,
  },
];

function MentionHintButton({ hint, onClick }) {
  const [showTooltip, setShowTooltip] = useState(false);

  // / gets the animated nav-glow effect, @ and # get grape
  const triggerClass = hint.trigger === '/' ? 'nav-glow-text' : 'text-grape';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onClick}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className="flex items-center gap-1 px-2 py-1 text-xs border border-paper/30 hover:border-paper/50 rounded transition-all"
      >
        <span className={triggerClass}>{hint.trigger}</span>
        <span className="text-paper/60">{hint.label}</span>
      </button>

      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute top-full left-0 mt-2 px-2 py-1 text-xs text-paper bg-ink border border-slate/30 rounded whitespace-nowrap z-50"
          >
            {hint.tooltip}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ModelSelector({ selectedModel, onSelect }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const selected = MODELS.find((m) => m.id === selectedModel) || MODELS[0];

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 px-2 py-1 text-xs text-slate/70 hover:text-slate transition-colors"
      >
        <span>Model:</span>
        <span className="text-paper/90">{selected.name}</span>
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute top-full right-0 mt-2 bg-ink border border-slate/30 rounded overflow-hidden z-50"
          >
            {MODELS.map((model) => (
              <button
                key={model.id}
                onClick={() => {
                  if (model.available) {
                    onSelect(model.id);
                    setIsOpen(false);
                  }
                }}
                disabled={!model.available}
                className={`flex items-center gap-3 px-3 py-1.5 text-left whitespace-nowrap transition-colors ${
                  model.available
                    ? "hover:bg-slate/20 cursor-pointer"
                    : "cursor-not-allowed"
                } ${model.id === selectedModel ? "bg-slate/20" : ""}`}
              >
                <span className={`text-xs ${model.available ? "text-paper" : "text-paper/50"}`}>{model.name}</span>
                <span className={`text-xs ${model.available ? "text-slate/60" : "text-paper/40"}`}>{model.note}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ChatInput({
  onSubmit,
  assets = [],
  brandKit = null,
  integrations = [],
  disabled = false,
  placeholder = "Ask anything...",
}) {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedModel, setSelectedModel] = useState("splot-4.5");
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const [dropdownLeft, setDropdownLeft] = useState(0);

  const {
    trigger,
    options,
    hasMore,
    highlightedIndex,
    selectedMentions,
    handleInputChange,
    selectOption,
    handleKeyDown: mentionKeyDown,
    resetMentions,
  } = useMentions({ assets, brandKit, integrations });

  // Calculate dropdown position based on trigger location
  useEffect(() => {
    if (trigger && options.length > 0) {
      requestAnimationFrame(() => {
        const triggerSpan = document.querySelector('.mention-trigger-char');
        const inputContainer = containerRef.current?.querySelector('.input-wrapper');
        if (triggerSpan && inputContainer) {
          const triggerRect = triggerSpan.getBoundingClientRect();
          const containerRect = inputContainer.getBoundingClientRect();
          const leftOffset = triggerRect.left - containerRect.left;
          const dropdownWidth = 192;
          const maxLeft = containerRect.width - dropdownWidth - 1;
          setDropdownLeft(Math.min(Math.max(0, leftOffset), maxLeft));
        }
      });
    }
  }, [trigger, value, options.length]);

  const handleSubmit = async () => {
    if (!value.trim() || isSubmitting || disabled) return;

    const messageContent = value;
    const messageMentions = { ...selectedMentions };

    // Clear input immediately for instant feedback
    setValue("");
    resetMentions();
    setIsSubmitting(true);

    try {
      await onSubmit(messageContent, messageMentions);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleKeyDown = (e) => {
    // Let mentions hook handle first
    const handled = mentionKeyDown(e);

    if (handled?.select) {
      const newText = selectOption(handled.select, value, trigger.triggerIndex);
      setValue(newText);
      // Keep focus on input
      setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }

    if (handled) return;

    // Regular submit on Enter (without shift)
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleChange = (e) => {
    const newValue = e.target.value;
    setValue(newValue);
    handleInputChange(newValue, e.target.selectionStart);

    // Auto-resize textarea
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
  };

  const handleOptionSelect = (option) => {
    const newText = selectOption(option, value, trigger.triggerIndex);
    setValue(newText);
    inputRef.current?.focus();
  };

  // Render styled text overlay with mentions colored
  const renderStyledOverlay = () => {
    // Parse text to find and color all mentions (@, #, /)
    // Regex matches @word, #word, or /word followed by space or end
    // Using [^\s]+ to match any non-whitespace chars (handles underscores, dots, filenames)
    const mentionRegex = /([@#/])([^\s]+)(?=\s|$)/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = mentionRegex.exec(value)) !== null) {
      // Add text before the mention
      if (match.index > lastIndex) {
        parts.push(
          <span key={`text-${lastIndex}`} className="text-paper">
            {value.slice(lastIndex, match.index)}
          </span>
        );
      }

      // Determine the color class based on trigger type
      const triggerChar = match[1];
      const isIntegration = triggerChar === '/';
      const colorClass = isIntegration ? 'nav-glow-text' : 'text-grape';

      // Add the colored mention
      parts.push(
        <span key={`mention-${match.index}`} className={colorClass}>
          {match[0]}
        </span>
      );

      lastIndex = match.index + match[0].length;
    }

    // Add remaining text
    if (lastIndex < value.length) {
      const remainingText = value.slice(lastIndex);

      // Check if there's an active trigger in the remaining text
      if (trigger && trigger.triggerIndex >= lastIndex) {
        const relativeIndex = trigger.triggerIndex - lastIndex;
        const beforeTrigger = remainingText.slice(0, relativeIndex);
        const triggerChar = remainingText.slice(relativeIndex, relativeIndex + 1);
        const afterTrigger = remainingText.slice(relativeIndex + 1);

        const isIntegration = trigger.type === 'integration';
        const triggerColorClass = isIntegration ? 'nav-glow-text' : 'text-grape';

        if (beforeTrigger) {
          parts.push(
            <span key="before-active" className="text-paper">{beforeTrigger}</span>
          );
        }
        parts.push(
          <span key="active-trigger" className={`mention-trigger-char ${triggerColorClass}`}>
            {triggerChar}
          </span>
        );
        if (afterTrigger) {
          parts.push(
            <span key="after-active" className="text-paper">{afterTrigger}</span>
          );
        }
      } else {
        parts.push(
          <span key="remaining" className="text-paper">{remainingText}</span>
        );
      }
    }

    return parts.length > 0 ? <>{parts}</> : <span className="text-paper">{value}</span>;
  };

  return (
    <div className="relative" ref={containerRef}>
      {/* Glow effect */}
      <motion.div
        className="absolute inset-0 pointer-events-none"
        animate={{ scale: isSubmitting ? 0.98 : 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        style={{ borderRadius: "12px 12px 12px 0" }}
      >
        <GlowEffect
          colors={GLOW_COLORS}
          mode="rotate"
          blur="medium"
          duration={5}
          style={{ borderRadius: "12px 12px 12px 0" }}
        />
      </motion.div>

      {/* Input container */}
      <motion.div
        className="relative bg-ink px-6 pt-4 pb-3 flex flex-col border border-slate/50"
        animate={{ scale: isSubmitting ? 0.98 : 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        style={{ borderRadius: "12px 12px 12px 0" }}
      >
        {/* Input wrapper for dropdown positioning */}
        <div className="relative input-wrapper">
          {/* Styled text overlay for trigger character positioning */}
          <div
            className="absolute inset-0 text-lg pointer-events-none whitespace-pre-wrap break-words overflow-hidden"
            aria-hidden="true"
          >
            {renderStyledOverlay()}
          </div>
          <textarea
            ref={inputRef}
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled || isSubmitting}
            rows={1}
            className="w-full bg-transparent text-transparent text-lg outline-none border-none placeholder:text-slate resize-none min-h-[28px] max-h-[200px]"
            style={{ caretColor: "#faf8f5" }}
          />
          {/* Mention dropdown - positioned relative to input-wrapper */}
          <AnimatePresence>
            {trigger && options.length > 0 && (
              <MentionDropdown
                options={options}
                highlightedIndex={highlightedIndex}
                triggerType={trigger.type}
                onSelect={handleOptionSelect}
                hasMore={hasMore}
                leftOffset={dropdownLeft}
                onShowMore={() => {
                  // TODO: Open modal with full search
                  console.log('Show more clicked for', trigger.type);
                }}
              />
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between mt-4">
          {/* Mention hint buttons */}
          <div className="flex gap-2">
            {MENTION_HINTS.map((hint) => (
              <MentionHintButton
                key={hint.trigger}
                hint={hint}
                onClick={() => {
                  setValue((prev) => prev + hint.trigger);
                  inputRef.current?.focus();
                  // Trigger the mention dropdown
                  setTimeout(() => {
                    handleInputChange(value + hint.trigger, value.length + 1);
                  }, 0);
                }}
              />
            ))}
          </div>

          {/* Model selector and submit */}
          <div className="flex items-center gap-2">
            <ModelSelector
              selectedModel={selectedModel}
              onSelect={setSelectedModel}
            />
            <button
              onClick={handleSubmit}
              disabled={!value.trim() || isSubmitting || disabled}
              className="flex items-center justify-center w-9 h-9 rounded-full bg-paper text-ink transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Send message"
            >
              <ArrowUpIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
