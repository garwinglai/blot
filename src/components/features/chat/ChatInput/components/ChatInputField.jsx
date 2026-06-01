"use client";

import { useRef, useCallback, useEffect } from "react";
import { AnimatePresence } from "motion/react";
import MentionDropdown from "../mentions/MentionDropdown";
import ChatInputTextOverlay from "./ChatInputTextOverlay";

export default function ChatInputField({
  value,
  inputRef,
  placeholder,
  disabled,
  trigger,
  options,
  hasMore,
  highlightedIndex,
  dropdownLeft,
  onChange,
  onKeyDown,
  onOptionSelect,
  onShowMore,
  onHighlightIndex,
  onAddNew,
  products,
  assets,
  compact = false,
}) {
  const overlayRef = useRef(null);

  const handleScroll = useCallback(() => {
    const ta = inputRef?.current;
    const overlay = overlayRef.current;
    if (ta && overlay) overlay.scrollTop = ta.scrollTop;
  }, [inputRef]);

  useEffect(() => {
    handleScroll();
  }, [value, handleScroll]);

  return (
    <div className={`relative input-wrapper ${trigger && options.length > 0 ? "z-[60]" : ""}`}>
      <div
        ref={overlayRef}
        className={`absolute inset-0 pointer-events-none whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden [&::-webkit-scrollbar]:hidden [scrollbar-width:none] ${compact ? "text-sm" : "text-md"}`}
        aria-hidden="true"
      >
        <ChatInputTextOverlay value={value} trigger={trigger} products={products} assets={assets} />
      </div>
      <textarea
        ref={inputRef}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onScroll={handleScroll}
        placeholder={placeholder}
        disabled={disabled}
        rows={1}
        className={`w-full bg-transparent text-transparent outline-none border-none placeholder:text-slate resize-none overflow-y-auto max-h-[7rem] ${compact ? "text-sm min-h-[24px]" : "text-md min-h-[28px]"}`}
        style={{ caretColor: "var(--color-cream)" }}
      />
      <AnimatePresence>
        {trigger && (options.length > 0 || trigger.type === 'product' || trigger.type === 'asset') && (
          <MentionDropdown
            options={options}
            highlightedIndex={highlightedIndex}
            triggerType={trigger.type}
            onSelect={onOptionSelect}
            onShowMore={onShowMore}
            onHighlightIndex={onHighlightIndex}
            onAddNew={onAddNew}
            hasMore={hasMore}
            leftOffset={dropdownLeft}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
