"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { IMAGE_SIZES } from "@/services/fal";
import MentionDropdown from "@/components/features/chat/ChatInput/MentionDropdown";
import MentionSearchModal from "@/components/features/chat/ChatInput/MentionSearchModal";

const SIZE_OPTIONS = Object.entries(IMAGE_SIZES).map(([key, value]) => ({
  value: key,
  label: value.label,
}));

/**
 * Parse input to detect @ asset mention trigger only
 */
function parseAssetTrigger(text, cursorPosition) {
  if (!text || cursorPosition === 0) {
    return { active: false, triggerIndex: -1, query: "" };
  }

  const beforeCursor = text.slice(0, cursorPosition);
  const lastIndex = beforeCursor.lastIndexOf("@");

  if (lastIndex === -1) {
    return { active: false, triggerIndex: -1, query: "" };
  }

  const afterTrigger = beforeCursor.slice(lastIndex + 1);

  // Check if there's a space (mention was completed)
  if (afterTrigger.includes(" ")) {
    return { active: false, triggerIndex: -1, query: "" };
  }

  // Check if trigger is at start or after whitespace
  if (lastIndex > 0 && !/\s/.test(beforeCursor[lastIndex - 1])) {
    return { active: false, triggerIndex: -1, query: "" };
  }

  return {
    active: true,
    type: "asset",
    triggerIndex: lastIndex,
    query: afterTrigger.toLowerCase(),
  };
}

/**
 * Filter assets for dropdown
 */
function filterAssets(query, assets) {
  const all = (assets || []).map((a) => ({
    id: a.id,
    label: a.name || a.file_name,
    type: "asset",
    meta: a.file_type || "file",
    url: a.url,
  }));

  const filtered = all.filter((o) =>
    o.label.toLowerCase().includes(query.toLowerCase())
  );

  return {
    options: filtered.slice(0, 2),
    hasMore: filtered.length > 2,
  };
}

/**
 * Ad generation input with chat bubble style
 * - @ mentions for assets only
 * - Size selector
 * - Enhance prompt button with typewriter effect
 */
export default function AdPromptInput({
  onGenerate,
  onEnhance,
  assets = [],
  disabled = false,
  isGenerating = false,
  isEnhancing = false,
  typewriterText = null,
  isTypewriting = false,
  placeholder = "Describe your ad...",
}) {
  const [value, setValue] = useState("");
  const [displayText, setDisplayText] = useState("");
  const [imageSize, setImageSize] = useState("landscape");
  const typewriterRef = useRef(null);
  const [trigger, setTrigger] = useState(null);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedAssets, setSelectedAssets] = useState([]);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [sizeDropdownOpen, setSizeDropdownOpen] = useState(false);
  const [dropdownLeft, setDropdownLeft] = useState(0);

  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const sizeDropdownRef = useRef(null);

  // Show typewriter text while typing, otherwise show value
  const textValue = isTypewriting ? displayText : value;

  // Get filtered options
  const { options, hasMore } = trigger
    ? filterAssets(query, assets)
    : { options: [], hasMore: false };

  // Calculate dropdown position
  useEffect(() => {
    if (trigger && options.length > 0) {
      requestAnimationFrame(() => {
        const triggerSpan = document.querySelector(".mention-trigger-char");
        const inputContainer =
          containerRef.current?.querySelector(".input-wrapper");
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

  // Close size dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        sizeDropdownRef.current &&
        !sizeDropdownRef.current.contains(e.target)
      ) {
        setSizeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Typewriter effect - animate enhanced prompt character by character
  useEffect(() => {
    if (isTypewriting && typewriterText) {
      setDisplayText("");
      let i = 0;
      const speed = 25; // ms per character

      typewriterRef.current = setInterval(() => {
        if (i < typewriterText.length) {
          setDisplayText(typewriterText.slice(0, i + 1));
          i++;
        } else {
          clearInterval(typewriterRef.current);
          // Set the final value
          setValue(typewriterText);
        }
      }, speed);

      return () => {
        if (typewriterRef.current) {
          clearInterval(typewriterRef.current);
        }
      };
    }
  }, [isTypewriting, typewriterText]);

  const handleInputChange = (text, cursorPosition) => {
    const parsed = parseAssetTrigger(text, cursorPosition);
    if (parsed.active) {
      setTrigger(parsed);
      setQuery(parsed.query);
      setHighlightedIndex(-1);
    } else {
      setTrigger(null);
      setQuery("");
    }
  };

  const selectOption = (option, inputText, triggerIndex) => {
    // Track the selected asset
    setSelectedAssets((prev) => [...prev, option]);

    // Build new input text with mention inserted
    const prefix = inputText.slice(0, triggerIndex);
    const suffix = inputText.slice(triggerIndex + 1 + query.length);
    const newText = `${prefix}@${option.label} ${suffix}`;

    // Clear trigger state
    setTrigger(null);
    setQuery("");

    return newText;
  };

  const handleSubmit = () => {
    if (!textValue.trim() || isGenerating || isTypewriting || disabled) return;

    // Get asset URLs from selected assets
    const assetUrls = selectedAssets
      .map((a) => a.url)
      .filter(Boolean);

    onGenerate?.({
      prompt: textValue,
      imageSize,
      referenceImageUrls: assetUrls,
    });
  };

  const handleEnhance = () => {
    if (!textValue.trim() || isEnhancing || isTypewriting || disabled) return;
    onEnhance?.(textValue);
  };

  const handleKeyDown = (e) => {
    // Handle mention navigation
    if (options.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((i) => (i + 1) % options.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((i) => (i - 1 + options.length) % options.length);
        return;
      }
      if (e.key === "Enter" && trigger && highlightedIndex >= 0) {
        e.preventDefault();
        const newText = selectOption(
          options[highlightedIndex],
          value,
          trigger.triggerIndex
        );
        setValue(newText);
        setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }
      if (e.key === "Escape") {
        setTrigger(null);
        return;
      }
      if (e.key === "Tab" && trigger && highlightedIndex >= 0) {
        e.preventDefault();
        const newText = selectOption(
          options[highlightedIndex],
          value,
          trigger.triggerIndex
        );
        setValue(newText);
        setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }
    }

    // Submit on Enter (without shift)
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
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + "px";
  };

  const handleOptionSelect = (option) => {
    const newText = selectOption(option, value, trigger.triggerIndex);
    setValue(newText);
    inputRef.current?.focus();
  };

  const handleModalSelect = (option) => {
    if (trigger) {
      const newText = selectOption(option, value, trigger.triggerIndex);
      setValue(newText);
    } else {
      const cursorPos = inputRef.current?.selectionStart ?? value.length;
      const before = value.slice(0, cursorPos);
      const after = value.slice(cursorPos);
      const needsSpace = before.length > 0 && !before.endsWith(" ");
      setValue(`${before}${needsSpace ? " " : ""}@${option.label} ${after}`);
      setSelectedAssets((prev) => [...prev, option]);
    }
    setSearchModalOpen(false);
    inputRef.current?.focus();
  };

  // Render styled text overlay with @ mentions colored
  const renderStyledOverlay = () => {
    const mentionRegex = /(@)([^\s]+)(?=\s|$)/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = mentionRegex.exec(textValue)) !== null) {
      if (match.index > lastIndex) {
        parts.push(
          <span key={`text-${lastIndex}`} className="text-paper">
            {textValue.slice(lastIndex, match.index)}
          </span>
        );
      }

      parts.push(
        <span key={`mention-${match.index}`} className="text-grape">
          {match[0]}
        </span>
      );

      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < textValue.length) {
      const remainingText = textValue.slice(lastIndex);

      if (trigger && trigger.triggerIndex >= lastIndex) {
        const relativeIndex = trigger.triggerIndex - lastIndex;
        const beforeTrigger = remainingText.slice(0, relativeIndex);
        const triggerChar = remainingText.slice(
          relativeIndex,
          relativeIndex + 1
        );
        const afterTrigger = remainingText.slice(relativeIndex + 1);

        if (beforeTrigger) {
          parts.push(
            <span key="before-active" className="text-paper">
              {beforeTrigger}
            </span>
          );
        }
        parts.push(
          <span key="active-trigger" className="mention-trigger-char text-grape">
            {triggerChar}
          </span>
        );
        if (afterTrigger) {
          parts.push(
            <span key="after-active" className="text-paper">
              {afterTrigger}
            </span>
          );
        }
      } else {
        parts.push(
          <span key="remaining" className="text-paper">
            {remainingText}
          </span>
        );
      }
    }

    return parts.length > 0 ? (
      <>{parts}</>
    ) : (
      <span className="text-paper">{textValue}</span>
    );
  };

  const selectedSizeLabel =
    SIZE_OPTIONS.find((opt) => opt.value === imageSize)?.label || "Landscape";

  const isLoading = isGenerating || isEnhancing || isTypewriting;
  const canSubmit = textValue.trim().length > 0 && !isLoading;

  return (
    <>
      <div className="relative" ref={containerRef}>
        {/* Glow effect */}
        <motion.div
          className="absolute inset-0 pointer-events-none"
          animate={{ scale: isLoading ? 0.98 : 1 }}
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
          className="relative bg-ink px-6 pt-4 pb-3 flex flex-col border border-slate"
          animate={{ scale: isLoading ? 0.98 : 1 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          style={{ borderRadius: "12px 12px 12px 0" }}
        >
          {/* Input wrapper */}
          <div className="relative input-wrapper">
            {/* Styled text overlay */}
            <div
              className="absolute inset-0 text-lg pointer-events-none whitespace-pre-wrap break-words overflow-hidden"
              aria-hidden="true"
            >
              {renderStyledOverlay()}
            </div>
            <textarea
              ref={inputRef}
              value={textValue}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              disabled={disabled || isLoading}
              rows={1}
              className="w-full bg-transparent text-transparent text-lg outline-none border-none placeholder:text-slate resize-none min-h-[28px] max-h-[200px]"
              style={{ caretColor: "var(--color-paper)" }}
            />

            {/* Mention dropdown */}
            <AnimatePresence>
              {trigger && options.length > 0 && (
                <MentionDropdown
                  options={options}
                  highlightedIndex={highlightedIndex}
                  triggerType="asset"
                  onSelect={handleOptionSelect}
                  hasMore={hasMore}
                  leftOffset={dropdownLeft}
                  onShowMore={() => setSearchModalOpen(true)}
                />
              )}
            </AnimatePresence>
          </div>

          {/* Bottom row: Asset hint, Size selector, Enhance button, Submit */}
          <div className="flex items-center justify-between mt-4">
            {/* Left side: Asset hint and Size selector */}
            <div className="flex items-center gap-2">
              {/* Asset hint button */}
              <div className="flex items-center gap-1 px-2 py-1 text-xs border border-paper/30 rounded">
                <span className="text-grape">@</span>
                <span className="text-paper/60">assets</span>
              </div>

              {/* Size selector */}
              <div className="relative" ref={sizeDropdownRef}>
                <button
                  type="button"
                  onClick={() => !isLoading && setSizeDropdownOpen(!sizeDropdownOpen)}
                  disabled={isLoading}
                  className="flex items-center gap-1 px-2 py-1 text-xs border border-paper/30 rounded text-paper/60 hover:text-paper transition-colors disabled:opacity-50"
                >
                  <span>{selectedSizeLabel}</span>
                  <svg
                    className={`w-3 h-3 transition-transform ${sizeDropdownOpen ? "rotate-180" : ""}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </button>

                {sizeDropdownOpen && (
                  <div className="absolute top-full mt-1 left-0 bg-silver border border-charcoal/10 rounded-lg shadow-lg py-1 min-w-max z-50">
                    {SIZE_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          setImageSize(option.value);
                          setSizeDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-sm transition-colors ${
                          option.value === imageSize
                            ? "bg-violet/10 text-violet"
                            : "text-ink hover:bg-lavender/30"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right side: Enhance and Submit buttons */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleEnhance}
                disabled={!canSubmit}
                className="text-sm text-slate hover:text-paper transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isEnhancing ? "Enhancing..." : "Enhance prompt"}
              </button>

              <button
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="flex items-center justify-center w-9 h-9 rounded-full bg-paper text-ink transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
                aria-label="Generate ad"
              >
                {isGenerating ? (
                  <div className="w-5 h-5 border-2 border-ink/30 border-t-ink rounded-full animate-spin" />
                ) : (
                  <ArrowUpIcon className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Asset search modal */}
      <MentionSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onSelect={handleModalSelect}
        triggerType="asset"
        assets={assets}
        integrations={[]}
      />
    </>
  );
}
