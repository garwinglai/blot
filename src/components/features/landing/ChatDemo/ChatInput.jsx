"use client";

import { useState, useRef, useEffect } from "react";
import AutocompleteDropdown from "./AutocompleteDropdown";
import {
  parseUserInput,
  parseUserInputForDisplay,
  getUserFilteredOptions,
  calcPopupPosition,
} from "./utils";

/**
 * User typing input mode for ChatDemo
 * Handles real user input with @ and / autocomplete
 */
export default function ChatInput({ containerRef, onOpenWaitlist, onBlur }) {
  const inputRef = useRef(null);
  const [userInput, setUserInput] = useState("");
  const [triggerType, setTriggerType] = useState(null);
  const [triggerIndex, setTriggerIndex] = useState(-1);
  const [popupOptions, setPopupOptions] = useState([]);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [popupPosition, setPopupPosition] = useState(null);

  // Calculate popup position when options change
  useEffect(() => {
    if (popupOptions.length > 0) {
      requestAnimationFrame(() => {
        const triggerSpan = document.querySelector(".user-trigger-char");
        if (triggerSpan && containerRef?.current) {
          const triggerRect = triggerSpan.getBoundingClientRect();
          const containerRect = containerRef.current.getBoundingClientRect();
          setPopupPosition(calcPopupPosition(triggerRect, containerRect));
        }
      });
    } else {
      setPopupPosition(null);
    }
  }, [popupOptions, userInput, containerRef]);

  const handleInputChange = (e) => {
    const newValue = e.target.value;
    setUserInput(newValue);

    const parsed = parseUserInput(newValue);
    if (parsed.active) {
      setTriggerType(parsed.triggerType);
      setTriggerIndex(parsed.triggerIndex);
      const options = getUserFilteredOptions(parsed.triggerType, parsed.filterText);
      setPopupOptions(options);
      setHighlightedIndex(-1);
    } else {
      setTriggerType(null);
      setTriggerIndex(-1);
      setPopupOptions([]);
    }
  };

  const handleBlur = (e) => {
    // Don't blur if clicking on the dropdown
    if (e.relatedTarget?.closest(".user-autocomplete-popup")) {
      return;
    }
    onBlur?.();
  };

  const handleKeyDown = (e) => {
    if (popupOptions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev < popupOptions.length - 1 ? prev + 1 : 0));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : popupOptions.length - 1));
        return;
      }
      if (e.key === "Enter" && highlightedIndex >= 0) {
        e.preventDefault();
        handleOptionSelect(popupOptions[highlightedIndex]);
        return;
      }
      if (e.key === "Escape") {
        setTriggerType(null);
        setPopupOptions([]);
        return;
      }
    }

    if (e.key === "Enter" && userInput.trim()) {
      e.preventDefault();
      onOpenWaitlist();
    }
  };

  const handleOptionSelect = (option) => {
    const beforeTrigger = userInput.substring(0, triggerIndex);
    const triggerChar = triggerType === "asset" ? "@" : "/";
    const newValue = `${beforeTrigger}${triggerChar}${option} `;
    setUserInput(newValue);
    setTriggerType(null);
    setTriggerIndex(-1);
    setPopupOptions([]);
    inputRef.current?.focus();
  };

  // Render styled text overlay
  // @ references use text-grape, / references use nav-glow-text
  const renderStyledInput = () => {
    const parts = parseUserInputForDisplay(userInput, triggerIndex);
    return parts.map((part) => {
      let colorClass = "text-paper";
      if (part.type === "reference") {
        colorClass = part.isIntegration ? "nav-glow-text" : "text-grape";
      }
      return (
        <span
          key={part.key}
          className={`${colorClass} ${part.isActiveTrigger ? "user-trigger-char" : ""}`}
        >
          {part.text}
        </span>
      );
    });
  };

  // Get the trigger character for the dropdown
  const getTriggerChar = () => {
    if (triggerType === "asset") return "@";
    if (triggerType === "integration") return "/";
    return "@";
  };

  return (
    <>
      <div className="relative">
        {/* Styled text overlay */}
        <div className="absolute inset-0 text-lg pointer-events-none whitespace-pre-wrap break-words">
          {renderStyledInput()}
        </div>
        {/* Actual input - text is transparent but caret shows */}
        <input
          ref={inputRef}
          type="text"
          value={userInput}
          onChange={handleInputChange}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          autoFocus
          className="w-full bg-transparent text-transparent text-lg outline-none border-none"
          style={{ caretColor: "var(--color-paper)" }}
        />
      </div>

      {/* Autocomplete popup */}
      {popupOptions.length > 0 && popupPosition !== null && (
        <AutocompleteDropdown
          options={popupOptions}
          highlightedIndex={highlightedIndex}
          triggerChar={getTriggerChar()}
          showMoreOption={triggerType === "asset"}
          position={popupPosition}
          onSelect={handleOptionSelect}
          onClickMore={onOpenWaitlist}
          className="user-autocomplete-popup"
        />
      )}
    </>
  );
}
