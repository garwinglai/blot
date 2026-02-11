"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowUpIcon, ChevronDownIcon, PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";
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

const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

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
  const [aspectRatio, setAspectRatio] = useState("square");
  const [aspectDropdownOpen, setAspectDropdownOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchModalType, setSearchModalType] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  // Attached images: { id, file, preview (local blob URL), uploading, url (signed URL after upload), error }
  const [attachedImages, setAttachedImages] = useState([]);
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const aspectRef = useRef(null);
  const fileInputRef = useRef(null);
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

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      attachedImages.forEach((img) => {
        if (img.preview) URL.revokeObjectURL(img.preview);
      });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Image upload logic ──────────────────────────────────────────────

  const uploadImageFile = useCallback(async (file) => {
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const preview = URL.createObjectURL(file);

    // Add to state immediately with local preview
    setAttachedImages((prev) => [...prev, { id, file, preview, uploading: true, url: null, error: null }]);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/assets/upload", { method: "POST", body: formData });
      const data = await response.json();

      if (response.ok && data.asset) {
        setAttachedImages((prev) =>
          prev.map((img) => (img.id === id ? { ...img, uploading: false, url: data.asset.url } : img))
        );
      } else {
        throw new Error(data.error || "Upload failed");
      }
    } catch (err) {
      setAttachedImages((prev) =>
        prev.map((img) => (img.id === id ? { ...img, uploading: false, error: err.message } : img))
      );
    }
  }, []);

  const handleFiles = useCallback((files) => {
    const imageFiles = Array.from(files).filter((f) => ACCEPTED_IMAGE_TYPES.includes(f.type));
    imageFiles.forEach(uploadImageFile);
  }, [uploadImageFile]);

  const removeImage = useCallback((id) => {
    setAttachedImages((prev) => {
      const img = prev.find((i) => i.id === id);
      if (img?.preview) URL.revokeObjectURL(img.preview);
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  // Drag & drop handlers
  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    // Only leave if we're actually leaving the container
    if (containerRef.current && !containerRef.current.contains(e.relatedTarget)) {
      setIsDragOver(false);
    }
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer?.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  }, [handleFiles]);

  // Paste handler for images
  const handlePaste = useCallback((e) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const imageFiles = [];
    for (const item of items) {
      if (item.type && ACCEPTED_IMAGE_TYPES.includes(item.type)) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }

    if (imageFiles.length > 0) {
      handleFiles(imageFiles);
    }
  }, [handleFiles]);

  // ── Submit ──────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!value.trim() || isSubmitting || disabled) return;

    // Check if any images are still uploading
    const stillUploading = attachedImages.some((img) => img.uploading);
    if (stillUploading) return;

    const messageContent = value;
    const messageMentions = { ...selectedMentions };

    // Collect image URLs from both sources:
    // 1. Drag/drop/paste uploaded images
    const uploadedImageUrls = attachedImages
      .filter((img) => img.url && !img.error)
      .map((img) => img.url);

    // 2. @ mentioned assets that are images (transformed assets have .type and .url)
    const mentionedImageUrls = (selectedMentions.assets || [])
      .map((assetId) => assets.find((a) => a.id === assetId))
      .filter((a) => a && a.type === "image" && a.url)
      .map((a) => a.url);

    const imageUrls = [...uploadedImageUrls, ...mentionedImageUrls];

    // Clear input immediately for instant feedback
    setValue("");
    resetMentions();
    setAttachedImages([]);
    setIsSubmitting(true);

    try {
      const model = autoMode ? "auto" : selectedModel;
      await onSubmit(messageContent, messageMentions, model, aspectRatio, imageUrls);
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

  const hasUploadingImages = attachedImages.some((img) => img.uploading);

  return (
    <>
    <div
      className="relative"
      ref={containerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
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

      {/* Drag overlay */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-30 flex items-center justify-center bg-ink/90 border-2 border-dashed border-grape/50 pointer-events-none"
            style={{ borderRadius: "12px 12px 12px 0" }}
          >
            <div className="flex items-center gap-2 text-grape">
              <PhotoIcon className="w-5 h-5" />
              <span className="text-sm font-medium">Drop image here</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input container */}
      <motion.div
        className="relative bg-ink px-6 pt-4 pb-3 flex flex-col border border-slate/50"
        animate={{ scale: isSubmitting ? 0.98 : 1 }}
        transition={{ duration: 0.15, ease: "easeOut" }}
        style={{ borderRadius: "12px 12px 12px 0" }}
      >
        {/* Attached image thumbnails */}
        <AnimatePresence>
          {attachedImages.length > 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex gap-2 mb-3 overflow-x-auto"
            >
              {attachedImages.map((img) => (
                <div key={img.id} className="relative shrink-0 group">
                  <img
                    src={img.preview}
                    alt=""
                    className={`w-16 h-16 rounded-lg object-cover border ${
                      img.error ? "border-apricot/50" : img.uploading ? "border-slate/30 opacity-60" : "border-slate/30"
                    }`}
                  />
                  {/* Upload spinner */}
                  {img.uploading && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <motion.div
                        className="w-5 h-5 rounded-full border-2 border-paper border-t-transparent"
                        animate={{ rotate: 360 }}
                        transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
                      />
                    </div>
                  )}
                  {/* Error indicator */}
                  {img.error && (
                    <div className="absolute inset-0 flex items-center justify-center bg-ink/60 rounded-lg">
                      <span className="text-[10px] text-apricot font-medium">Failed</span>
                    </div>
                  )}
                  {/* Remove button */}
                  <button
                    onClick={() => removeImage(img.id)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-ink border border-slate/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-slate/30"
                  >
                    <XMarkIcon className="w-3 h-3 text-paper" />
                  </button>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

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
            onPaste={handlePaste}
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
            {/* Image upload button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-2 py-1 text-xs text-paper/50 hover:text-paper/80 transition-colors"
              title="Upload image"
            >
              <PhotoIcon className="w-4 h-4" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_IMAGE_TYPES.join(",")}
              multiple
              onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}
              className="hidden"
            />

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
            />
            <button
              onClick={handleSubmit}
              disabled={!value.trim() || isSubmitting || disabled || hasUploadingImages}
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
