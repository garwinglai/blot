"use client";

import { useState, useRef, useEffect } from "react";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { AnimatePresence } from "motion/react";
import { LoadingPlaceholder } from "@/components/ui";
import { useAssets } from "@/hooks";
import { MentionDropdown, MentionSearchModal } from "@/components/features/chat/ChatInput";

/**
 * Parse input to detect @ asset mention trigger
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
    meta: a.type || "file",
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
 * Button to add an asset as a new layer in the editor
 * Uses mention-style asset selection (type @ to search)
 */
export default function AddAssetButton({ adId, onLayerAdded }) {
  const [isOpen, setIsOpen] = useState(false);
  const [value, setValue] = useState("");
  const [trigger, setTrigger] = useState(null);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  const inputRef = useRef(null);
  const containerRef = useRef(null);

  const { assets } = useAssets();

  // Get filtered options
  const { options, hasMore } = trigger
    ? filterAssets(query, assets)
    : { options: [], hasMore: false };

  // Auto-focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [isOpen]);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setValue("");
        setTrigger(null);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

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

  const handleAddAsset = async (asset) => {
    setIsAdding(true);
    setIsOpen(false);
    setValue("");
    setTrigger(null);

    try {
      const response = await fetch(`/api/ads/${adId}/layers/add`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetUrl: asset.url,
          assetName: asset.label || asset.name,
          removeBackground: true,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to add layer");
      }

      if (onLayerAdded) {
        onLayerAdded(data.layer);
      }
    } catch (error) {
      console.error("Failed to add asset as layer:", error);
    } finally {
      setIsAdding(false);
    }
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
        handleAddAsset(options[highlightedIndex]);
        return;
      }
      if (e.key === "Escape") {
        setTrigger(null);
        return;
      }
      if (e.key === "Tab" && trigger && highlightedIndex >= 0) {
        e.preventDefault();
        handleAddAsset(options[highlightedIndex]);
        return;
      }
    }

    // Close on Escape
    if (e.key === "Escape") {
      setIsOpen(false);
      setValue("");
    }
  };

  const handleChange = (e) => {
    const newValue = e.target.value;
    setValue(newValue);
    handleInputChange(newValue, e.target.selectionStart);
  };

  const handleOptionSelect = (option) => {
    handleAddAsset(option);
  };

  // The picker now confirms a batch (Enter / Add button) and hands back the full
  // set of staged picks. Add each as its own layer.
  const handleModalCommit = (options) => {
    setSearchModalOpen(false);
    const list = Array.isArray(options) ? options : [options];
    list.filter(Boolean).forEach((option) => handleAddAsset(option));
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen(true)}
        disabled={isAdding}
        className="p-2 rounded-lg hover:bg-lavender/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        title="Add asset as layer"
      >
        {isAdding ? (
          <LoadingPlaceholder className="w-5 h-5" />
        ) : (
          <PhotoIcon className="w-5 h-5 text-slate" />
        )}
        <span className="text-sm text-slate">Add Asset</span>
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-2 w-64 bg-white border border-charcoal/10 rounded-lg shadow-lg p-3 z-50">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              placeholder="Type @ to search assets..."
              className="w-full px-3 py-2 text-sm bg-silver/30 border border-charcoal/10 rounded-lg outline-none focus:border-violet"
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
                  leftOffset={0}
                  onShowMore={() => setSearchModalOpen(true)}
                />
              )}
            </AnimatePresence>
          </div>

          <p className="text-xs text-slate mt-2">
            Type @ to search your assets
          </p>
        </div>
      )}

      {/* Asset search modal */}
      <MentionSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onCommit={handleModalCommit}
        triggerType="asset"
        assets={assets}
        integrations={[]}
      />
    </div>
  );
}
