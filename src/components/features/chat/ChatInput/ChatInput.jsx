"use client";

import { useRef, useEffect, useMemo, useState, useCallback } from "react";
import { motion } from "motion/react";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import useChatInput from "./hooks/useChatInput";
import { ChatImageRow, useChatImageRow } from "../ChatImageRow";
import MentionSearchModal from "./mentions/MentionSearchModal";
import ChatInputField from "./components/ChatInputField";
import ChatInputUploadOverlay from "./components/ChatInputUploadOverlay";
import ChatInputToolbar from "./components/ChatInputToolbar";
import { findUnresolvedMentions } from "./utils/resolveMentions";
import { ClockIcon, XMarkIcon } from "@heroicons/react/24/outline";

const ROTATING_PLACEHOLDERS = [
  "Any advertising needs I can help with?",
  "Type @ to reference a product.",
  "Drop an image to start a creative.",
  "Ask about your numbers.",
  "Show me what's working.",
];
const TYPE_INTERVAL_MS = 45;
const DELETE_INTERVAL_MS = 25;
const HOLD_FULL_MS = 2200;
const HOLD_EMPTY_MS = 400;
export default function ChatInput({
  conversationId = null,
  onSubmit,
  onAbort = null,
  queuedMessage = null,
  onCancelQueued = null,
  assets = [],
  products = [],
  disabled = false,
  isLoading = false,
  placeholder = null,
  prefillText = null,
  onPrefillConsumed = null,
  onUploadFile = null,
  compact = false,
  onStartPlanning = null,
  isPlanning = false,
}) {
  const { openPanel } = useWorkspace();

  const handleAddNew = useCallback((triggerType) => {
    openPanel(triggerType === 'product' ? "products" : "assets");
  }, [openPanel]);

  const ui = useChatInput({
    conversationId,
    onSubmit,
    assets,
    products,
    disabled,
    prefillText,
    onPrefillConsumed,
    onUploadFile,
    onAddNew: handleAddNew,
  });

  const imageRow = useChatImageRow({
    draftImages: ui.draftImages,
    value: ui.value,
    setValue: ui.setValue,
    setDraftImages: ui.setDraftImages,
    inputRef: ui.inputRef,
    pendingCursorRef: ui.pendingCursorRef,
  });

  // Auto-focus input when streaming finishes (isLoading: true→false)
  const prevLoadingRef = useRef(isLoading);
  useEffect(() => {
    if (prevLoadingRef.current && !isLoading) {
      requestAnimationFrame(() => ui.inputRef.current?.focus());
    }
    prevLoadingRef.current = isLoading;
  }, [isLoading]);

  const ringClass = ui.isDragOver || ui.isUploadingDrop ? "ring-2 ring-plum/50 ring-inset" : "";
  // isBusy ONLY drives the brief scale-down animation. The textarea is NOT
  // disabled by it — users must be able to type during a stream so the
  // orchestration's queue can pick up the next message. Drag/upload still
  // disables the textarea because the user can't safely type during a drop.
  const isBusy = ui.isSubmitting || ui.isUploadingDrop;

  const unresolvedMentions = useMemo(
    () => findUnresolvedMentions(ui.value, { products, assets }),
    [ui.value, products, assets]
  );
  const showUnresolvedHint = unresolvedMentions.length > 0 && !ui.trigger;

  // Typewriter placeholder — type out, hold, delete, advance. Only runs when
  // the caller didn't pass an explicit placeholder string AND the input is
  // empty (so the placeholder is actually visible — no point animating bytes
  // the user can't see). Idle while the input has content, resumes when it
  // empties out.
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [placeholderChars, setPlaceholderChars] = useState(0);
  const [placeholderPhase, setPlaceholderPhase] = useState("typing"); // "typing" | "holding-full" | "deleting" | "holding-empty"
  const useRotating = placeholder === null;
  useEffect(() => {
    if (!useRotating) return;
    if (ui.value) return; // pause animation while user has text
    const current = ROTATING_PLACEHOLDERS[placeholderIndex] || "";
    let delay;
    if (placeholderPhase === "typing") {
      delay = TYPE_INTERVAL_MS;
    } else if (placeholderPhase === "holding-full") {
      delay = HOLD_FULL_MS;
    } else if (placeholderPhase === "deleting") {
      delay = DELETE_INTERVAL_MS;
    } else {
      delay = HOLD_EMPTY_MS;
    }
    const id = setTimeout(() => {
      if (placeholderPhase === "typing") {
        if (placeholderChars < current.length) setPlaceholderChars((c) => c + 1);
        else setPlaceholderPhase("holding-full");
      } else if (placeholderPhase === "holding-full") {
        setPlaceholderPhase("deleting");
      } else if (placeholderPhase === "deleting") {
        if (placeholderChars > 0) setPlaceholderChars((c) => c - 1);
        else setPlaceholderPhase("holding-empty");
      } else {
        setPlaceholderIndex((i) => (i + 1) % ROTATING_PLACEHOLDERS.length);
        setPlaceholderPhase("typing");
      }
    }, delay);
    return () => clearTimeout(id);
  }, [useRotating, ui.value, placeholderIndex, placeholderChars, placeholderPhase]);
  const effectivePlaceholder = useRotating
    ? (ROTATING_PLACEHOLDERS[placeholderIndex] || "").slice(0, placeholderChars)
    : placeholder;

  return (
    <>
      <div className="flex items-end gap-0 mb-2">
        <div className="flex-1 min-w-0">
          <ChatImageRow
            images={imageRow.combinedImages}
            activeImageIds={imageRow.activeImageIds}
            multiSelectOrder={imageRow.multiSelectOrder}
            onThumbnailClick={imageRow.handleThumbnailClick}
            onRemove={imageRow.handleRemoveDraft}
            getSelectionNumber={imageRow.getSelectionNumber}
          />
        </div>
      </div>
      {imageRow.combinedImages.length > 1 && (
        <p className="text-[11px] text-ink/50 pl-2 mb-1 select-none">
          cmd+click to select multiple
        </p>
      )}
      {queuedMessage && (
        <div className="flex items-center gap-2 mb-2 px-3 py-1.5 bg-ink/[0.04] border border-ink/10 rounded-full text-[12px] text-ink/70">
          <ClockIcon className="w-3.5 h-3.5 flex-shrink-0 text-ink/50" />
          <span className="flex-shrink-0 text-ink/55">Sending next:</span>
          <span className="truncate flex-1 text-ink/80">
            {queuedMessage.content || (queuedMessage.imageCount > 0 ? `${queuedMessage.imageCount} image${queuedMessage.imageCount === 1 ? "" : "s"}` : "")}
          </span>
          {onCancelQueued && (
            <button
              type="button"
              onClick={onCancelQueued}
              className="flex-shrink-0 p-0.5 rounded hover:bg-ink/10 text-ink/50 hover:text-ink/80 transition-colors"
              aria-label="Cancel queued message"
            >
              <XMarkIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
      <div className="relative" ref={ui.containerRef}>
        <motion.div className="absolute inset-0 pointer-events-none" animate={{ scale: isBusy ? 0.98 : 1 }} transition={{ duration: 0.15, ease: "easeOut" }} style={{ borderRadius: "12px 12px 12px 0" }}>
          <GlowEffect colors={GLOW_COLORS} mode="rotate" blur="medium" duration={5} style={{ borderRadius: "12px 12px 12px 0" }} />
        </motion.div>
        <motion.div
          className={`relative bg-ink flex flex-col-reverse border border-slate/50 ${ringClass} ${compact ? "px-4 pt-3 pb-2" : "px-6 pt-4 pb-3"}`}
          animate={{ scale: isBusy ? 0.98 : 1 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          style={{ borderRadius: "12px 12px 12px 0" }}
          onDragOver={ui.handleDragOver}
          onDragLeave={ui.handleDragLeave}
          onDrop={ui.handleDrop}
        >
          <ChatInputUploadOverlay isUploading={ui.isUploadingDrop} />
          <ChatInputToolbar
            autoMode={ui.autoMode}
            onAutoModeChange={ui.setAutoMode}
            selectedModel={ui.selectedModel}
            onSelectModel={ui.setSelectedModel}
            onSubmit={ui.handleSubmit}
            canSubmit={ui.canSubmit}
            isStreaming={isLoading}
            onAbort={onAbort}
            onInsertTrigger={ui.insertTrigger}
            onStartPlanning={onStartPlanning}
            isPlanning={isPlanning}
            compact={compact}
          />
          <ChatInputField
            value={ui.value}
            inputRef={ui.inputRef}
            placeholder={effectivePlaceholder}
            disabled={ui.isUploadingDrop}
            trigger={ui.trigger}
            options={ui.options}
            hasMore={ui.hasMore}
            highlightedIndex={ui.highlightedIndex}
            dropdownLeft={ui.dropdownLeft}
            onChange={ui.handleChange}
            onKeyDown={ui.handleKeyDown}
            onOptionSelect={ui.handleOptionSelect}
            onShowMore={() => ui.openSearchModal(ui.trigger.type)}
            onHighlightIndex={ui.onHighlightIndex}
            onAddNew={ui.clearTriggerAndAddNew}
            products={products}
            assets={assets}
            compact={compact}
          />
        </motion.div>
      </div>
      {showUnresolvedHint && (
        <p className="text-[11px] text-apricot/80 mt-1.5 px-1 select-none">
          Couldn't match {unresolvedMentions.map((m) => `${m.char}${m.label}`).join(", ")} in your catalog. Type{" "}
          <code className="text-apricot/90 bg-apricot/10 px-1 rounded">@</code> to pick a product or{" "}
          <code className="text-apricot/90 bg-apricot/10 px-1 rounded">#</code> for an asset — or remove the token.
        </p>
      )}
      <MentionSearchModal
        isOpen={ui.searchModalOpen}
        onClose={ui.closeSearchModal}
        onSelect={ui.handleModalSelect}
        triggerType={ui.searchModalType}
        assets={assets}
        products={products}
      />
    </>
  );
}
