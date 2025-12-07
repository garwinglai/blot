"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDownIcon, ArrowUpIcon } from "@heroicons/react/24/outline";
import PopoverButton from "./components/PopoverButton";
import {
  CHAT_PROMPTS,
  TYPING_CONFIG,
  ASSET_LIBRARY,
  BRANDING_OPTIONS,
} from "./constants";

const {
  TYPING_SPEED,
  DELETING_SPEED,
  PAUSE_DURATION,
  POPUP_SHOW_DELAY,
  FILTER_TYPE_DELAY,
  HIGHLIGHT_DELAY,
  SELECT_DELAY,
} = TYPING_CONFIG;

// Animation phases
const PHASE = {
  TYPING_BEFORE: "typing_before",
  TYPING_SIMPLE: "typing_simple",
  SHOWING_POPUP: "showing_popup",
  FILTERING: "filtering",
  HIGHLIGHTING: "highlighting",
  SELECTING: "selecting",
  TYPING_AFTER: "typing_after",
  PAUSING: "pausing",
  DELETING: "deleting",
};

export default function ChatDemo({ onOpenWaitlist }) {
  const [currentPromptIndex, setCurrentPromptIndex] = useState(0);
  const [phase, setPhase] = useState(PHASE.TYPING_SIMPLE);
  const [displayedText, setDisplayedText] = useState("");
  const [filterText, setFilterText] = useState("");
  const [filterIndex, setFilterIndex] = useState(0);
  const [showPopup, setShowPopup] = useState(false);
  const [popupOptions, setPopupOptions] = useState([]);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [userInput, setUserInput] = useState("");
  const [activePopover, setActivePopover] = useState(null);
  const [userTriggerType, setUserTriggerType] = useState(null); // 'asset' or 'branding'
  const [userTriggerIndex, setUserTriggerIndex] = useState(-1); // position of @ or # in input
  const [userFilterText, setUserFilterText] = useState("");
  const [userPopupOptions, setUserPopupOptions] = useState([]);
  const [userHighlightedIndex, setUserHighlightedIndex] = useState(-1);
  const [popupLeft, setPopupLeft] = useState(null); // Track popup position to avoid jump
  const [userPopupLeft, setUserPopupLeft] = useState(null);
  const chatBubbleRef = useRef(null);
  const inputRef = useRef(null);
  const triggerRef = useRef(null);

  const currentPrompt = CHAT_PROMPTS[currentPromptIndex];

  // Initialize phase based on prompt type
  useEffect(() => {
    if (currentPrompt.type === "simple") {
      setPhase(PHASE.TYPING_SIMPLE);
    } else {
      setPhase(PHASE.TYPING_BEFORE);
    }
  }, [currentPromptIndex, currentPrompt.type]);

  // Get filtered assets based on current filter text
  const getFilteredAssets = useCallback((filter) => {
    if (!filter) {
      return ASSET_LIBRARY.slice(0, 2);
    }
    return ASSET_LIBRARY.filter((asset) =>
      asset.toLowerCase().startsWith(filter.toLowerCase())
    ).slice(0, 2);
  }, []);

  // Update popup position after trigger element renders
  useEffect(() => {
    if (showPopup && triggerRef.current && chatBubbleRef.current) {
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const containerRect = chatBubbleRef.current.getBoundingClientRect();
      const leftOffset = triggerRect.left - containerRect.left;
      const dropdownWidth = 192; // w-48 = 12rem = 192px
      const containerWidth = containerRect.width;
      const rightEdgeGap = 1; // 1px gap from right edge

      // Check if dropdown would overflow right edge
      if (leftOffset + dropdownWidth > containerWidth - rightEdgeGap) {
        // Position so right edge has 1px gap from container right edge
        setPopupLeft(containerWidth - dropdownWidth - rightEdgeGap);
      } else {
        setPopupLeft(leftOffset);
      }
    }
  }, [showPopup, phase, filterText]);

  // Update user popup position after trigger element renders
  useEffect(() => {
    if (userPopupOptions.length > 0) {
      // Use requestAnimationFrame to ensure DOM has updated
      requestAnimationFrame(() => {
        const triggerSpan = document.querySelector('.user-trigger-char');
        if (triggerSpan && chatBubbleRef.current) {
          const triggerRect = triggerSpan.getBoundingClientRect();
          const containerRect = chatBubbleRef.current.getBoundingClientRect();
          const leftOffset = triggerRect.left - containerRect.left;
          const dropdownWidth = 192; // w-48 = 12rem = 192px
          const containerWidth = containerRect.width;
          const rightEdgeGap = 1; // 1px gap from right edge

          // Check if dropdown would overflow right edge
          if (leftOffset + dropdownWidth > containerWidth - rightEdgeGap) {
            // Position so right edge has 1px gap from container right edge
            setUserPopupLeft(containerWidth - dropdownWidth - rightEdgeGap);
          } else {
            setUserPopupLeft(leftOffset);
          }
        }
      });
    }
  }, [userPopupOptions, userInput]);

  // Build the full display with colored references
  const renderDisplayText = () => {
    const prompt = currentPrompt;
    const parts = [];

    // Add "Ask Blot to " prefix
    parts.push(
      <span key="prefix" className="text-silver">
        Ask Blot to{" "}
      </span>
    );

    // Simple prompt type
    if (prompt.type === "simple") {
      if (phase === PHASE.DELETING) {
        parts.push(
          <span key="simple" className="text-silver">
            {displayedText}
          </span>
        );
      } else {
        parts.push(
          <span key="simple" className="text-silver">
            {displayedText}
          </span>
        );
      }
    }

    // Asset or Branding prompt type
    if ((prompt.type === "asset" || prompt.type === "branding") && prompt.beforeRef) {
      const selectedName =
        prompt.type === "asset"
          ? prompt.selectedAsset
          : prompt.selectedBranding;

      if (phase === PHASE.DELETING) {
        // During delete, parse displayedText to show proper coloring
        // displayedText contains the actual remaining text
        const fullRef = `${prompt.refTrigger}${selectedName}`;
        const beforeLen = prompt.beforeRef.length;
        const refLen = fullRef.length;
        const remainingLen = displayedText.length;

        // Calculate what's left based on remaining length
        // Full text structure: beforeRef + fullRef + afterRef
        // We delete from the end, so:
        // - First afterRef disappears
        // - Then fullRef disappears
        // - Then beforeRef disappears

        const afterLen = prompt.afterRef?.length || 0;
        const totalLen = beforeLen + refLen + afterLen;
        const deletedChars = totalLen - remainingLen;

        if (deletedChars < afterLen) {
          // Still have some afterRef
          const afterRemaining = afterLen - deletedChars;
          parts.push(
            <span key="before" className="text-silver">
              {prompt.beforeRef}
            </span>
          );
          parts.push(
            <span key="ref" className="text-grape">
              {fullRef}
            </span>
          );
          parts.push(
            <span key="after" className="text-silver">
              {prompt.afterRef.substring(0, afterRemaining)}
            </span>
          );
        } else if (deletedChars < afterLen + refLen) {
          // afterRef is gone, deleting fullRef
          const refRemaining = (afterLen + refLen) - deletedChars;
          parts.push(
            <span key="before" className="text-silver">
              {prompt.beforeRef}
            </span>
          );
          parts.push(
            <span key="ref" className="text-grape">
              {fullRef.substring(0, refRemaining)}
            </span>
          );
        } else {
          // afterRef and fullRef are gone, deleting beforeRef
          const beforeRemaining = remainingLen;
          parts.push(
            <span key="before" className="text-silver">
              {prompt.beforeRef.substring(0, beforeRemaining)}
            </span>
          );
        }
      } else if (phase === PHASE.TYPING_BEFORE) {
        parts.push(
          <span key="before" className="text-silver">
            {displayedText}
          </span>
        );
      } else if (
        phase === PHASE.SHOWING_POPUP ||
        phase === PHASE.FILTERING ||
        phase === PHASE.HIGHLIGHTING ||
        phase === PHASE.SELECTING
      ) {
        parts.push(
          <span key="before" className="text-silver">
            {prompt.beforeRef}
          </span>
        );
        parts.push(
          <span key="trigger" ref={triggerRef} className="text-grape">
            {prompt.refTrigger}
            {filterText}
          </span>
        );
      } else if (phase === PHASE.TYPING_AFTER || phase === PHASE.PAUSING) {
        parts.push(
          <span key="before" className="text-silver">
            {prompt.beforeRef}
          </span>
        );
        parts.push(
          <span key="ref" className="text-grape">
            {prompt.refTrigger}
            {selectedName}
          </span>
        );
        parts.push(
          <span key="after" className="text-silver">
            {displayedText}
          </span>
        );
      }
    }

    return parts;
  };

  // Main animation effect
  useEffect(() => {
    if (isUserTyping) return;

    let timer;
    const prompt = currentPrompt;

    switch (phase) {
      case PHASE.TYPING_SIMPLE:
        if (prompt.type !== "simple") {
          setPhase(PHASE.TYPING_BEFORE);
          break;
        }
        if (displayedText.length < prompt.text.length) {
          timer = setTimeout(() => {
            setDisplayedText(prompt.text.substring(0, displayedText.length + 1));
          }, TYPING_SPEED);
        } else {
          timer = setTimeout(() => {
            setPhase(PHASE.PAUSING);
          }, PAUSE_DURATION);
        }
        break;

      case PHASE.TYPING_BEFORE:
        // Guard: only run if prompt has beforeRef (asset/branding type)
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        if (displayedText.length < prompt.beforeRef.length) {
          timer = setTimeout(() => {
            setDisplayedText(
              prompt.beforeRef.substring(0, displayedText.length + 1)
            );
          }, TYPING_SPEED);
        } else {
          timer = setTimeout(() => {
            setShowPopup(true);
            if (prompt.type === "branding") {
              setPopupOptions(BRANDING_OPTIONS);
            } else {
              setPopupOptions(getFilteredAssets(""));
            }
            setPhase(PHASE.SHOWING_POPUP);
          }, POPUP_SHOW_DELAY);
        }
        break;

      case PHASE.SHOWING_POPUP:
        // Guard for simple prompts
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        if (prompt.type === "branding") {
          timer = setTimeout(() => {
            setPhase(PHASE.HIGHLIGHTING);
          }, HIGHLIGHT_DELAY);
        } else {
          timer = setTimeout(() => {
            setPhase(PHASE.FILTERING);
          }, FILTER_TYPE_DELAY);
        }
        break;

      case PHASE.FILTERING:
        // Guard for non-asset prompts
        if (prompt.type !== "asset" || !prompt.filterSequence) {
          setPhase(PHASE.HIGHLIGHTING);
          break;
        }
        if (filterIndex < prompt.filterSequence.length) {
          timer = setTimeout(() => {
            const newFilter = prompt.filterSequence[filterIndex];
            setFilterText(newFilter);
            setPopupOptions(getFilteredAssets(newFilter));
            setFilterIndex(filterIndex + 1);
          }, FILTER_TYPE_DELAY);
        } else {
          timer = setTimeout(() => {
            setPhase(PHASE.HIGHLIGHTING);
          }, HIGHLIGHT_DELAY);
        }
        break;

      case PHASE.HIGHLIGHTING:
        // Guard for simple prompts
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        {
          const selectedName =
            prompt.type === "asset"
              ? prompt.selectedAsset
              : prompt.selectedBranding;
          const idx = popupOptions.findIndex((opt) => opt === selectedName);
          setHighlightedIndex(idx >= 0 ? idx : 0);

          timer = setTimeout(() => {
            setPhase(PHASE.SELECTING);
          }, SELECT_DELAY);
        }
        break;

      case PHASE.SELECTING:
        // Guard for simple prompts
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        setShowPopup(false);
        setHighlightedIndex(-1);
        setPopupLeft(null); // Reset position for next time
        setDisplayedText("");
        timer = setTimeout(() => {
          setPhase(PHASE.TYPING_AFTER);
        }, 100);
        break;

      case PHASE.TYPING_AFTER:
        // Guard for simple prompts
        if (prompt.type === "simple" || !prompt.afterRef) {
          setPhase(PHASE.PAUSING);
          break;
        }
        if (displayedText.length < prompt.afterRef.length) {
          timer = setTimeout(() => {
            setDisplayedText(
              prompt.afterRef.substring(0, displayedText.length + 1)
            );
          }, TYPING_SPEED);
        } else {
          timer = setTimeout(() => {
            setPhase(PHASE.PAUSING);
          }, PAUSE_DURATION);
        }
        break;

      case PHASE.PAUSING:
        timer = setTimeout(() => {
          setPhase(PHASE.DELETING);
          if (prompt.type === "simple") {
            setDisplayedText(prompt.text);
          } else {
            const selectedName =
              prompt.type === "asset"
                ? prompt.selectedAsset
                : prompt.selectedBranding;
            // Build full reference string: @AssetName or #BrandingName
            const fullRef = `${prompt.refTrigger}${selectedName}`;
            const fullLen =
              prompt.beforeRef.length +
              fullRef.length +
              (prompt.afterRef?.length || 0);
            // Use placeholder string to track remaining length during deletion
            setDisplayedText("x".repeat(fullLen));
          }
        }, 100);
        break;

      case PHASE.DELETING:
        if (displayedText.length > 0) {
          timer = setTimeout(() => {
            setDisplayedText(displayedText.substring(0, displayedText.length - 1));
          }, DELETING_SPEED);
        } else {
          // Move to next prompt
          const nextIndex = (currentPromptIndex + 1) % CHAT_PROMPTS.length;
          setCurrentPromptIndex(nextIndex);
          setFilterText("");
          setFilterIndex(0);
          setPopupOptions([]);
          setDisplayedText("");
        }
        break;
    }

    return () => clearTimeout(timer);
  }, [
    phase,
    displayedText,
    filterIndex,
    currentPrompt,
    currentPromptIndex,
    isUserTyping,
    popupOptions,
    getFilteredAssets,
  ]);

  const handleClick = () => {
    setIsUserTyping(true);
    setDisplayedText("");
    setShowPopup(false);
    setPopupLeft(null); // Reset position
  };

  // Parse user input for @ or # triggers
  const parseUserInput = (text) => {
    // Find the last @ or # that's not already completed (not followed by a completed reference)
    const atIndex = text.lastIndexOf("@");
    const hashIndex = text.lastIndexOf("#");

    // Determine which trigger is active (the later one in the string)
    let triggerIndex = -1;
    let triggerType = null;
    let triggerChar = "";

    if (atIndex > hashIndex) {
      triggerIndex = atIndex;
      triggerType = "asset";
      triggerChar = "@";
    } else if (hashIndex > atIndex) {
      triggerIndex = hashIndex;
      triggerType = "branding";
      triggerChar = "#";
    }

    if (triggerIndex === -1) {
      return { active: false };
    }

    // Get the text after the trigger (the filter)
    const afterTrigger = text.substring(triggerIndex + 1);

    // If there's a space after the trigger text, the autocomplete is done
    if (afterTrigger.includes(" ")) {
      return { active: false };
    }

    return {
      active: true,
      triggerType,
      triggerChar,
      triggerIndex,
      filterText: afterTrigger,
    };
  };

  // Get filtered options for user typing
  const getUserFilteredOptions = (triggerType, filterText) => {
    if (triggerType === "branding") {
      if (!filterText) return BRANDING_OPTIONS;
      return BRANDING_OPTIONS.filter((opt) =>
        opt.toLowerCase().startsWith(filterText.toLowerCase())
      );
    } else {
      if (!filterText) return ASSET_LIBRARY.slice(0, 2);
      return ASSET_LIBRARY.filter((asset) =>
        asset.toLowerCase().startsWith(filterText.toLowerCase())
      ).slice(0, 2);
    }
  };

  const handleInputChange = (e) => {
    const newValue = e.target.value;
    setUserInput(newValue);

    // Check for autocomplete triggers
    const parsed = parseUserInput(newValue);
    if (parsed.active) {
      setUserTriggerType(parsed.triggerType);
      setUserTriggerIndex(parsed.triggerIndex);
      setUserFilterText(parsed.filterText);
      const options = getUserFilteredOptions(parsed.triggerType, parsed.filterText);
      setUserPopupOptions(options);
      setUserHighlightedIndex(-1);
    } else {
      setUserTriggerType(null);
      setUserTriggerIndex(-1);
      setUserFilterText("");
      setUserPopupOptions([]);
    }
  };

  const handleBlur = (e) => {
    // Don't blur if clicking on the dropdown
    if (e.relatedTarget?.closest(".user-autocomplete-popup")) {
      return;
    }
    setIsUserTyping(false);
    setUserInput("");
    setUserTriggerType(null);
    setUserTriggerIndex(-1);
    setUserFilterText("");
    setUserPopupOptions([]);
    setUserPopupLeft(null); // Reset position for next time
    setDisplayedText("");
    setFilterText("");
    setFilterIndex(0);
    if (currentPrompt.type === "simple") {
      setPhase(PHASE.TYPING_SIMPLE);
    } else {
      setPhase(PHASE.TYPING_BEFORE);
    }
  };

  const handleKeyDown = (e) => {
    // Handle arrow keys for dropdown navigation
    if (userPopupOptions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setUserHighlightedIndex((prev) =>
          prev < userPopupOptions.length - 1 ? prev + 1 : 0
        );
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setUserHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : userPopupOptions.length - 1
        );
        return;
      }
      if (e.key === "Enter" && userHighlightedIndex >= 0) {
        e.preventDefault();
        handleUserOptionSelect(userPopupOptions[userHighlightedIndex]);
        return;
      }
      if (e.key === "Escape") {
        setUserTriggerType(null);
        setUserPopupOptions([]);
        return;
      }
    }

    if (e.key === "Enter" && userInput.trim()) {
      e.preventDefault();
      onOpenWaitlist();
    }
  };

  const handleUserOptionSelect = (option) => {
    // Replace the trigger + filter with trigger + selected option + space
    const beforeTrigger = userInput.substring(0, userTriggerIndex);
    const triggerChar = userTriggerType === "asset" ? "@" : "#";
    const newValue = `${beforeTrigger}${triggerChar}${option} `;
    setUserInput(newValue);
    setUserTriggerType(null);
    setUserTriggerIndex(-1);
    setUserFilterText("");
    setUserPopupOptions([]);
    // Focus back on input
    inputRef.current?.focus();
  };

  const handleUserClickMore = () => {
    onOpenWaitlist();
  };

  // Render user input with colored @ and # references
  const renderUserInput = () => {
    if (!userInput) {
      return null;
    }

    // Parse the input to find @ and # references
    // A reference is @ or # followed by text until a space
    const parts = [];
    let i = 0;
    let partIndex = 0;

    while (i < userInput.length) {
      const char = userInput[i];

      if (char === "@" || char === "#") {
        // Find the end of this reference (next space or end of string)
        let endIndex = i + 1;
        while (endIndex < userInput.length && userInput[endIndex] !== " ") {
          endIndex++;
        }

        // Check if this is the active trigger (for positioning the popup)
        const isActiveTrigger = i === userTriggerIndex;

        // Add the reference in grape color
        parts.push(
          <span
            key={partIndex++}
            className={`text-grape ${isActiveTrigger ? 'user-trigger-char' : ''}`}
          >
            {userInput.substring(i, endIndex)}
          </span>
        );
        i = endIndex;
      } else {
        // Find the next @ or # or end of string
        let endIndex = i + 1;
        while (
          endIndex < userInput.length &&
          userInput[endIndex] !== "@" &&
          userInput[endIndex] !== "#"
        ) {
          endIndex++;
        }

        // Add regular text in paper color
        parts.push(
          <span key={partIndex++} className="text-paper">
            {userInput.substring(i, endIndex)}
          </span>
        );
        i = endIndex;
      }
    }

    return parts;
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
        <div ref={chatBubbleRef} className="chat-bubble bg-ink px-6 pt-4 pb-3 flex flex-col border border-slate relative">
          {/* Input area - min-h allows for 2 lines of text so wrapping doesn't expand the box */}
          <div onClick={handleClick} className="cursor-text min-h-[56px]">
            {isUserTyping ? (
              <div className="relative">
                {/* Styled text overlay - positioned exactly over input */}
                <div className="absolute inset-0 text-lg pointer-events-none whitespace-pre-wrap break-words">
                  {renderUserInput()}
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
                  style={{ caretColor: '#faf8f5' }}
                />
              </div>
            ) : (
              <p className="text-lg">
                {renderDisplayText()}
              </p>
            )}
          </div>

          {/* Animation Autocomplete Popup - only show when position is calculated */}
          {showPopup && !isUserTyping && popupLeft !== null && (
            <div
              className="absolute top-12 bg-silver border border-slate rounded-none shadow-lg py-0.5 w-48 z-20"
              style={{ left: `${popupLeft}px` }}
            >
              {popupOptions.map((option, index) => (
                <div
                  key={option}
                  className={`px-2 py-1 text-xs cursor-pointer transition-colors border-b border-slate/30 last:border-b-0 ${
                    highlightedIndex === index
                      ? "bg-slate/20 text-plum"
                      : "text-ink hover:bg-slate/10"
                  }`}
                >
                  {currentPrompt.refTrigger}{option}
                </div>
              ))}
              {currentPrompt.type === "asset" && (
                <div className="px-2 py-1 text-xs text-slate border-t border-slate/30">
                  Click to see more...
                </div>
              )}
            </div>
          )}

          {/* User Typing Autocomplete Popup - only show when position is calculated */}
          {isUserTyping && userPopupOptions.length > 0 && userPopupLeft !== null && (
            <div
              className="user-autocomplete-popup absolute top-12 bg-silver border border-slate rounded-none shadow-lg py-0.5 w-48 z-20"
              style={{ left: `${userPopupLeft}px` }}
            >
              {userPopupOptions.map((option, index) => (
                <div
                  key={option}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleUserOptionSelect(option);
                  }}
                  className={`px-2 py-1 text-xs cursor-pointer transition-colors border-b border-slate/30 last:border-b-0 ${
                    userHighlightedIndex === index
                      ? "bg-slate/20 text-plum"
                      : "text-ink hover:bg-slate/10"
                  }`}
                >
                  {userTriggerType === "asset" ? "@" : "#"}{option}
                </div>
              ))}
              {userTriggerType === "asset" && (
                <div
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleUserClickMore();
                  }}
                  className="px-2 py-1 text-xs text-slate border-t border-slate/30 cursor-pointer hover:bg-slate/10"
                >
                  Click to see more...
                </div>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-between mt-8">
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
