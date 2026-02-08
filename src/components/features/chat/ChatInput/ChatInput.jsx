"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUpIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { useMentions } from "./useMentions";
import MentionDropdown from "./MentionDropdown";
import MentionSearchModal from "./MentionSearchModal";
import MentionHintButton from "./MentionHintButton";
import ModelSelector from "./ModelSelector";

const ASPECT_RATIOS = [
  { id: "square",       label: "aspect 1:1" },
  { id: "portrait_4x5", label: "aspect 4:5" },
  { id: "story",        label: "aspect 9:16" },
  { id: "landscape",    label: "aspect 16:9" },
];

const MENTION_HINTS = [
  {
    trigger: "@",
    label: "assets",
    tooltip: "Use @ to reference your uploaded assets",
  },
];

export default function ChatInput({
  onSubmit,
  assets = [],
  integrations = [],
  disabled = false,
  placeholder = "Ask anything...",
  prefillText = null,
  onPrefillConsumed = null,
}) {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [selectedModel, setSelectedModel] = useState("auto");
  const [selectedImageModel, setSelectedImageModel] = useState("auto");
  const [aspectRatio, setAspectRatio] = useState("square");
  const [aspectDropdownOpen, setAspectDropdownOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchModalType, setSearchModalType] = useState(null);
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const aspectRef = useRef(null);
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
  } = useMentions({ assets, integrations });

  // Apply prefill from outside (e.g. suggestive prompts)
  useEffect(() => {
    if (prefillText) {
      setValue(prefillText);
      onPrefillConsumed?.();
      inputRef.current?.focus();
    }
  }, [prefillText, onPrefillConsumed]);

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
      const model = autoMode ? "auto" : selectedModel;
      const imageModel = autoMode ? "auto" : selectedImageModel;
      await onSubmit(messageContent, messageMentions, model, imageModel, aspectRatio);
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

  // Handle selection from the search modal
  const handleModalSelect = (option) => {
    // Get the trigger character for this option type
    const triggerChar = option.type === 'asset' ? '@' : '/';

    // If there's an active trigger, replace it; otherwise append
    if (trigger) {
      const newText = selectOption(option, value, trigger.triggerIndex);
      setValue(newText);
    } else {
      // Append mention at cursor or end
      const cursorPos = inputRef.current?.selectionStart ?? value.length;
      const before = value.slice(0, cursorPos);
      const after = value.slice(cursorPos);
      const needsSpace = before.length > 0 && !before.endsWith(' ');
      setValue(`${before}${needsSpace ? ' ' : ''}${triggerChar}${option.label} ${after}`);
    }

    setSearchModalOpen(false);
    inputRef.current?.focus();
  };

  // Render styled text overlay with mentions colored
  const renderStyledOverlay = () => {
    // Parse text to find and color all mentions (@ and /)
    // Regex matches @word or /word followed by space or end
    const mentionRegex = /([@/])([^\s]+)(?=\s|$)/g;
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
    <>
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
            style={{ caretColor: "var(--color-paper)" }}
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
                  setSearchModalType(trigger.type);
                  setSearchModalOpen(true);
                }}
              />
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between mt-4">
          <div className="flex items-center gap-2">
            {MENTION_HINTS.map((hint) => (
              <MentionHintButton key={hint.trigger} hint={hint} />
            ))}
            <div className="relative" ref={aspectRef}>
              <button
                type="button"
                onClick={() => setAspectDropdownOpen(!aspectDropdownOpen)}
                className="flex items-center gap-1 px-2 py-1 text-xs border border-paper/30 rounded text-paper/60 hover:text-paper transition-colors"
              >
                <span>{ASPECT_RATIOS.find((r) => r.id === aspectRatio)?.label ?? "aspect 1:1"}</span>
                <ChevronDownIcon className={`w-3 h-3 transition-transform ${aspectDropdownOpen ? "rotate-180" : ""}`} />
              </button>
              <AnimatePresence>
                {aspectDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    className="absolute bottom-full left-0 mb-2 bg-ink border border-slate/30 rounded-lg overflow-hidden z-50 min-w-[100px]"
                  >
                    {ASPECT_RATIOS.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => { setAspectRatio(r.id); setAspectDropdownOpen(false); }}
                        className={`flex items-center w-full px-3 py-1.5 text-left text-xs transition-colors hover:bg-slate/20 ${
                          r.id === aspectRatio ? "text-paper font-medium bg-slate/15" : "text-paper/70"
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ModelSelector
              autoMode={autoMode}
              onAutoModeChange={setAutoMode}
              selectedModel={selectedModel}
              onSelectModel={setSelectedModel}
              selectedImageModel={selectedImageModel}
              onSelectImageModel={setSelectedImageModel}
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

    {/* Mention search modal */}
    <MentionSearchModal
      isOpen={searchModalOpen}
      onClose={() => setSearchModalOpen(false)}
      onSelect={handleModalSelect}
      triggerType={searchModalType}
      assets={assets}
      integrations={integrations}
    />
    </>
  );
}
