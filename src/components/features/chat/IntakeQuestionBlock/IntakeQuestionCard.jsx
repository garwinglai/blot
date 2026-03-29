"use client";

import { useState, useRef } from "react";
import { ChatBubbleLeftIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import useIntakeNavigation from "./useIntakeNavigation";
import UrlInputOption from "./UrlInputOption";

/**
 * Claude-style numbered question card with curated options.
 * Used for Goal, Budget, Landing Page, and Margin questions.
 */
export default function IntakeQuestionCard({
  question,
  options = [],
  selected,
  onSelect,
  onChatAbout,
  onSkip,
  skippable,
  disabled,
  onNext,
  onPrev,
}) {
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  // Seed custom values from selected prop so typed text survives navigate-back
  const [customValues, setCustomValues] = useState(() => {
    if (selected?.isCustom) return { [selected.id]: selected.label };
    return {};
  });
  const inputRefs = useRef({});

  // Total options: curated + "Chat more about this"
  const totalOptions = options.length + 1;

  const handleSelect = (idx) => {
    if (disabled) return;
    if (idx < options.length) {
      const opt = options[idx];
      if (opt.isCustomInput || opt.isUrlInput) {
        inputRefs.current[opt.id]?.focus();
        return;
      }
      if (opt.isDropdown) {
        setDropdownOpen((prev) => !prev);
        return;
      }
      onSelect(opt);
    } else if (idx === options.length) {
      onChatAbout?.();
    }
  };

  const handleCustomSubmit = (opt, e) => {
    e.preventDefault();
    const val = (customValues[opt.id] || "").trim();
    if (val && !disabled) {
      onSelect({ id: opt.id, label: val, isCustom: true });
    }
  };

  useIntakeNavigation({
    optionCount: totalOptions,
    focusedIndex,
    setFocusedIndex,
    onSelect: handleSelect,
    onCancel: () => {},
    disabled,
    onNext,
    onPrev,
  });

  return (
    <div className="flex flex-col gap-1" role="listbox" aria-label={question}>
      {options.map((opt, i) => {
        const isFocused = focusedIndex === i;
        const isSelected = selected?.id === opt.id;

        // URL input with validation + thumbnail preview
        if (opt.isUrlInput) {
          return (
            <UrlInputOption
              key={opt.id}
              index={i + 1}
              value={customValues[opt.id] || ""}
              onChange={(val) => setCustomValues((prev) => ({ ...prev, [opt.id]: val }))}
              onSubmit={(resolvedUrl) => onSelect({ id: opt.id, label: resolvedUrl, isCustom: true })}
              onFocus={() => setFocusedIndex(i)}
              onMouseEnter={() => setFocusedIndex(i)}
              isFocused={isFocused}
              isSelected={isSelected}
              disabled={disabled}
              placeholder={opt.label}
              onRegisterInput={(el) => { inputRefs.current[opt.id] = el; }}
            />
          );
        }

        // Generic inline text input (e.g., "Type your own goal")
        if (opt.isCustomInput) {
          return (
            <div
              key={opt.id}
              className={`
                flex items-start gap-3 px-3 py-2.5 rounded-lg transition-colors border
                ${isFocused ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
                ${disabled ? "cursor-not-allowed opacity-60" : ""}
              `}
              onMouseEnter={() => setFocusedIndex(i)}
              onClick={() => {
                setFocusedIndex(i);
                inputRefs.current[opt.id]?.focus();
              }}
            >
              <span
                className={`
                  w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5
                  ${isFocused ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
                `}
              >
                {i + 1}
              </span>
              <form onSubmit={(e) => handleCustomSubmit(opt, e)} className="flex-1 min-w-0">
                <input
                  ref={(el) => { inputRefs.current[opt.id] = el; }}
                  type="text"
                  value={customValues[opt.id] || ""}
                  onChange={(e) => setCustomValues((prev) => ({ ...prev, [opt.id]: e.target.value }))}
                  placeholder={opt.label}
                  disabled={disabled}
                  className="w-full bg-transparent text-[14px] text-ink placeholder:text-slate/40 outline-none"
                  onFocus={() => setFocusedIndex(i)}
                />
                {opt.description && (
                  <span className="text-[12px] leading-snug text-slate/50 block mt-0.5">{opt.description}</span>
                )}
              </form>
            </div>
          );
        }

        // Expandable dropdown for remaining objectives
        if (opt.isDropdown) {
          return (
            <div key={opt.id} className="flex flex-col">
              <button
                type="button"
                onClick={() => handleSelect(i)}
                onMouseEnter={() => setFocusedIndex(i)}
                disabled={disabled}
                className={`
                  group flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
                  ${isFocused ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
                  ${disabled ? "cursor-not-allowed opacity-60" : ""}
                `}
              >
                <span
                  className={`
                    w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium
                    ${isFocused ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
                  `}
                >
                  {i + 1}
                </span>
                <span className="text-[14px] font-medium text-ink flex-1">{opt.label}</span>
                <ChevronDownIcon className={`w-4 h-4 text-slate/50 transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
              </button>
              {dropdownOpen && opt.dropdownOptions?.map((sub) => {
                const subSelected = selected?.id === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => { if (!disabled) onSelect(sub); }}
                    disabled={disabled}
                    className={`
                      flex items-start gap-3 pl-12 pr-3 py-2 rounded-lg text-left transition-colors
                      ${subSelected ? "bg-plum/5" : "hover:bg-slate/5"}
                      ${disabled ? "cursor-not-allowed opacity-60" : ""}
                    `}
                  >
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-medium text-ink">
                          {sub.label}
                          {sub.tag && <span className="text-slate/40 font-normal"> ({sub.tag})</span>}
                        </span>
                      </div>
                      {sub.description && (
                        <span className="text-[12px] leading-snug text-slate/70">{sub.description}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        }

        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => handleSelect(i)}
            onMouseEnter={() => setFocusedIndex(i)}
            disabled={disabled}
            className={`
              group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
              ${isFocused ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
              ${disabled ? "cursor-not-allowed opacity-60" : ""}
            `}
            role="option"
            aria-selected={isSelected}
          >
            <span
              className={`
                w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5
                ${isFocused ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
              `}
            >
              {i + 1}
            </span>
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-medium leading-snug text-ink">
                  {opt.label}
                  {opt.tag && <span className="text-slate/40 font-normal"> ({opt.tag})</span>}
                </span>
                {opt.recommended && (
                  <span className="text-[10px] text-plum/70 font-medium shrink-0">Recommended</span>
                )}
              </div>
              {opt.description && (
                <span className="text-[12px] leading-snug text-slate/70">{opt.description}</span>
              )}
            </div>
            {isFocused && !disabled && (
              <span className="text-[11px] text-slate/40 mt-1 shrink-0">↵</span>
            )}
          </button>
        );
      })}

      {/* "Chat more about this" option */}
      {(() => {
        const chatSelected = selected?.id === "chat_more";
        return (
          <button
            type="button"
            onClick={() => handleSelect(options.length)}
            onMouseEnter={() => setFocusedIndex(options.length)}
            disabled={disabled}
            className={`
              flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
              ${focusedIndex === options.length ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
              ${disabled ? "cursor-not-allowed opacity-60" : ""}
            `}
          >
            <span
              className={`
                w-6 h-6 rounded-full flex items-center justify-center shrink-0
                ${chatSelected ? "bg-ink" : ""}
              `}
            >
              <ChatBubbleLeftIcon className={`w-4 h-4 shrink-0 ${chatSelected ? "text-paper" : "text-slate/50"}`} />
            </span>
            <span className="text-[14px] text-slate/70">Chat more about this</span>
          </button>
        );
      })()}

      {skippable && (
        <div className="flex justify-end mt-1">
          <button
            type="button"
            onClick={onSkip}
            disabled={disabled}
            className="text-[12px] text-slate/50 hover:text-slate/70 transition-colors px-2 py-1"
          >
            Skip for now
          </button>
        </div>
      )}
    </div>
  );
}
