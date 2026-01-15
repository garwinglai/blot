"use client";

import { useState, useEffect, useRef } from "react";
import AutocompleteDropdown from "./AutocompleteDropdown";
import { getFilteredAssets, getFilteredIntegrations, calcPopupPosition } from "./utils";
import { CHAT_PROMPTS, TYPING_CONFIG, INTEGRATION_OPTIONS, PHASE } from "./constants";

const {
  TYPING_SPEED,
  DELETING_SPEED,
  PAUSE_DURATION,
  POPUP_SHOW_DELAY,
  FILTER_TYPE_DELAY,
  HIGHLIGHT_DELAY,
  SELECT_DELAY,
} = TYPING_CONFIG;

/**
 * Animated demo mode for ChatDemo
 * Shows typewriter animation cycling through prompts
 */
export default function ChatAnimation({ containerRef, isActive = true }) {
  const [currentPromptIndex, setCurrentPromptIndex] = useState(0);
  const [phase, setPhase] = useState(PHASE.TYPING_SIMPLE);
  const [displayedText, setDisplayedText] = useState("");
  const [filterText, setFilterText] = useState("");
  const [filterIndex, setFilterIndex] = useState(0);
  const [showPopup, setShowPopup] = useState(false);
  const [popupOptions, setPopupOptions] = useState([]);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [popupPosition, setPopupPosition] = useState(null);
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

  // Calculate popup position
  useEffect(() => {
    if (showPopup && triggerRef.current && containerRef?.current) {
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const containerRect = containerRef.current.getBoundingClientRect();
      setPopupPosition(calcPopupPosition(triggerRect, containerRect));
    }
  }, [showPopup, phase, filterText, containerRef]);

  // Main animation effect
  useEffect(() => {
    if (!isActive) return;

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
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        if (displayedText.length < prompt.beforeRef.length) {
          timer = setTimeout(() => {
            setDisplayedText(prompt.beforeRef.substring(0, displayedText.length + 1));
          }, TYPING_SPEED);
        } else {
          timer = setTimeout(() => {
            setShowPopup(true);
            if (prompt.type === "integration") {
              setPopupOptions(INTEGRATION_OPTIONS);
            } else {
              setPopupOptions(getFilteredAssets(""));
            }
            setPhase(PHASE.SHOWING_POPUP);
          }, POPUP_SHOW_DELAY);
        }
        break;

      case PHASE.SHOWING_POPUP:
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        // Both asset and integration types can have filter sequences
        timer = setTimeout(() => {
          if (prompt.filterSequence) {
            setPhase(PHASE.FILTERING);
          } else {
            setPhase(PHASE.HIGHLIGHTING);
          }
        }, FILTER_TYPE_DELAY);
        break;

      case PHASE.FILTERING:
        if (!prompt.filterSequence) {
          setPhase(PHASE.HIGHLIGHTING);
          break;
        }
        if (filterIndex < prompt.filterSequence.length) {
          timer = setTimeout(() => {
            const newFilter = prompt.filterSequence[filterIndex];
            setFilterText(newFilter);
            if (prompt.type === "integration") {
              setPopupOptions(getFilteredIntegrations(newFilter));
            } else {
              setPopupOptions(getFilteredAssets(newFilter));
            }
            setFilterIndex(filterIndex + 1);
          }, FILTER_TYPE_DELAY);
        } else {
          timer = setTimeout(() => {
            setPhase(PHASE.HIGHLIGHTING);
          }, HIGHLIGHT_DELAY);
        }
        break;

      case PHASE.HIGHLIGHTING:
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        {
          const selectedName =
            prompt.type === "asset" ? prompt.selectedAsset : prompt.selectedIntegration;
          const idx = popupOptions.findIndex((opt) => opt === selectedName);
          setHighlightedIndex(idx >= 0 ? idx : 0);
          timer = setTimeout(() => {
            setPhase(PHASE.SELECTING);
          }, SELECT_DELAY);
        }
        break;

      case PHASE.SELECTING:
        if (prompt.type === "simple") {
          setPhase(PHASE.TYPING_SIMPLE);
          break;
        }
        setShowPopup(false);
        setHighlightedIndex(-1);
        setPopupPosition(null);
        setDisplayedText("");
        timer = setTimeout(() => {
          setPhase(PHASE.TYPING_AFTER);
        }, 100);
        break;

      case PHASE.TYPING_AFTER:
        if (prompt.type === "simple" || !prompt.afterRef) {
          setPhase(PHASE.PAUSING);
          break;
        }
        if (displayedText.length < prompt.afterRef.length) {
          timer = setTimeout(() => {
            setDisplayedText(prompt.afterRef.substring(0, displayedText.length + 1));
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
              prompt.type === "asset" ? prompt.selectedAsset : prompt.selectedIntegration;
            const fullRef = `${prompt.refTrigger}${selectedName}`;
            const fullLen =
              prompt.beforeRef.length + fullRef.length + (prompt.afterRef?.length || 0);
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
    isActive,
    popupOptions,
  ]);

  // Render the display text with proper coloring
  // @ references use text-grape, / references use nav-glow-text
  const renderDisplayText = () => {
    const prompt = currentPrompt;
    const parts = [];
    const isIntegration = prompt.type === "integration";
    const refColorClass = isIntegration ? "nav-glow-text" : "text-grape";

    parts.push(
      <span key="prefix" className="text-silver">
        Ask Blot to{" "}
      </span>
    );

    if (prompt.type === "simple") {
      parts.push(
        <span key="simple" className="text-silver">
          {displayedText}
        </span>
      );
    }

    if ((prompt.type === "asset" || prompt.type === "integration") && prompt.beforeRef) {
      const selectedName = prompt.type === "asset" ? prompt.selectedAsset : prompt.selectedIntegration;

      if (phase === PHASE.DELETING) {
        const fullRef = `${prompt.refTrigger}${selectedName}`;
        const beforeLen = prompt.beforeRef.length;
        const refLen = fullRef.length;
        const remainingLen = displayedText.length;
        const afterLen = prompt.afterRef?.length || 0;
        const totalLen = beforeLen + refLen + afterLen;
        const deletedChars = totalLen - remainingLen;

        if (deletedChars < afterLen) {
          const afterRemaining = afterLen - deletedChars;
          parts.push(
            <span key="before" className="text-silver">
              {prompt.beforeRef}
            </span>
          );
          parts.push(
            <span key="ref" className={refColorClass}>
              {fullRef}
            </span>
          );
          parts.push(
            <span key="after" className="text-silver">
              {prompt.afterRef.substring(0, afterRemaining)}
            </span>
          );
        } else if (deletedChars < afterLen + refLen) {
          const refRemaining = afterLen + refLen - deletedChars;
          parts.push(
            <span key="before" className="text-silver">
              {prompt.beforeRef}
            </span>
          );
          parts.push(
            <span key="ref" className={refColorClass}>
              {fullRef.substring(0, refRemaining)}
            </span>
          );
        } else {
          parts.push(
            <span key="before" className="text-silver">
              {prompt.beforeRef.substring(0, remainingLen)}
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
          <span key="trigger" ref={triggerRef} className={refColorClass}>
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
          <span key="ref" className={refColorClass}>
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

  return (
    <>
      <p className="text-base md:text-lg leading-snug">{renderDisplayText()}</p>

      {showPopup && popupPosition !== null && (
        <AutocompleteDropdown
          options={popupOptions}
          highlightedIndex={highlightedIndex}
          triggerChar={currentPrompt.refTrigger}
          showMoreOption={currentPrompt.type === "asset"}
          position={popupPosition}
        />
      )}
    </>
  );
}
