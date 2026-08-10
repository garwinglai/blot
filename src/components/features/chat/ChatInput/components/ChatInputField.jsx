"use client";

import { useRef, useCallback, useLayoutEffect } from "react";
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

  // Layout effect, not a passive one: the caret lives in the textarea while the
  // words the user sees live in the overlay, so a single frame of drift between
  // the two reads as the text jumping away from the cursor.
  useLayoutEffect(() => {
    handleScroll();
  }, [value, handleScroll]);

  // The textarea and the overlay must agree on font size, line height and
  // content width to the pixel — the caret is positioned by one and the glyphs
  // are painted by the other. Line height is set explicitly (browser `normal`
  // is font-dependent and clipped descenders on the last visible row), and the
  // cap is an exact multiple of it so the box never ends mid-line. Scrollbars
  // are hidden on BOTH so a system "always show scrollbars" setting can't
  // narrow one and rewrap its text differently from the other.
  const metrics = compact
    ? "text-sm leading-6 max-h-24" // 4 rows x 24px
    : "text-base leading-7 max-h-28"; // 4 rows x 28px
  const noScrollbar = "[&::-webkit-scrollbar]:hidden [scrollbar-width:none]";

  return (
    <div className={`relative input-wrapper ${trigger && options.length > 0 ? "z-[60]" : ""}`}>
      <div
        ref={overlayRef}
        className={`absolute inset-0 pointer-events-none whitespace-pre-wrap break-words overflow-y-auto overflow-x-hidden ${noScrollbar} ${metrics}`}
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
        className={`w-full bg-transparent text-transparent outline-none border-none placeholder:text-slate resize-none overflow-y-auto ${noScrollbar} ${metrics} ${compact ? "min-h-6" : "min-h-7"}`}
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
