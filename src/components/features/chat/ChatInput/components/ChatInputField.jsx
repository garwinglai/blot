"use client";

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
  compact = false,
}) {
  return (
    <div className="relative input-wrapper">
      <div className={`absolute inset-0 pointer-events-none whitespace-pre-wrap break-words overflow-hidden ${compact ? "text-sm" : "text-md"}`} aria-hidden="true">
        <ChatInputTextOverlay value={value} trigger={trigger} />
      </div>
      <textarea
        ref={inputRef}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        rows={1}
        className={`w-full bg-transparent text-transparent outline-none border-none placeholder:text-slate resize-none max-h-[200px] ${compact ? "text-sm min-h-[24px]" : "text-md min-h-[28px]"}`}
        style={{ caretColor: "var(--color-paper)" }}
      />
      <AnimatePresence>
        {trigger && options.length > 0 && (
          <MentionDropdown
            options={options}
            highlightedIndex={highlightedIndex}
            triggerType={trigger.type}
            onSelect={onOptionSelect}
            hasMore={hasMore}
            leftOffset={dropdownLeft}
            onShowMore={onShowMore}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
