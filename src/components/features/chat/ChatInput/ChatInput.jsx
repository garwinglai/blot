"use client";

import { useRef, useEffect, useCallback } from "react";
import { motion } from "motion/react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { GlowEffect } from "@/components/ui";
import { GLOW_COLORS } from "@/constants/glowColors";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import useChatInput from "./hooks/useChatInput";
import { ChatImageRow, useChatImageRow } from "../ChatImageRow";
import MentionSearchModal from "./mentions/MentionSearchModal";
import ChatInputField from "./components/ChatInputField";
import ChatInputUploadOverlay from "./components/ChatInputUploadOverlay";
import ChatInputToolbar from "./components/ChatInputToolbar";
import PlanThumbnail from "../PlanThumbnail";

export default function ChatInput({
  onSubmit,
  assets = [],
  integrations = [],
  products = [],
  disabled = false,
  isLoading = false,
  placeholder = "Any advertising needs I can help with?",
  prefillText = null,
  onPrefillConsumed = null,
  onUploadFile = null,
  compact = false,
  intakeActive = false,
  intakePaused = null,
  onResumeIntake = null,
  chatImages = [],
  hasPlan = false,
  onViewPlan,
  planThumbnailAnimated = false,
  onPlanThumbnailAnimated,
}) {
  const { openPanel } = useWorkspace();

  const handleAddNew = useCallback((triggerType) => {
    openPanel("assets", triggerType === 'product' ? { tab: "products" } : undefined);
  }, [openPanel]);

  const ui = useChatInput({
    onSubmit,
    assets,
    integrations,
    products,
    disabled,
    prefillText,
    onPrefillConsumed,
    onUploadFile,
    onAddNew: handleAddNew,
  });

  const imageRow = useChatImageRow({
    chatImages,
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
  const isBusy = ui.isSubmitting || ui.isUploadingDrop;

  if (intakeActive) {
    return (
      <div className="relative">
        <div
          className="bg-ink/60 flex items-center justify-center px-6 py-4 border border-slate/30"
          style={{ borderRadius: "12px 12px 12px 0" }}
        >
          <span className="text-sm text-paper/50">Use the options above to answer</span>
        </div>
      </div>
    );
  }

  return (
    <>
      {intakePaused && onResumeIntake && (
        <div className="flex justify-center mb-2">
          <button
            type="button"
            onClick={onResumeIntake}
            disabled={isLoading}
            className={`flex items-center gap-2 px-4 py-2 text-[13px] font-medium rounded-lg transition-colors border ${
              isLoading
                ? "text-slate/40 bg-plum/5 border-slate/20 cursor-not-allowed"
                : "text-plum bg-plum/10 hover:bg-plum/20 border-plum/20"
            }`}
          >
            {isLoading ? (
              <div className="w-4 h-4 border border-slate/30 border-t-slate/60 rounded-full animate-spin" />
            ) : (
              <ArrowPathIcon className="w-4 h-4" />
            )}
            Continue campaign plan
          </button>
        </div>
      )}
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
        {hasPlan && (
          <>
            {imageRow.combinedImages.length > 0 && (
              <div className="w-px h-8 bg-slate/15 mx-2 flex-shrink-0" />
            )}
            <PlanThumbnail
              onClick={() => { onViewPlan?.(); onPlanThumbnailAnimated?.(); }}
              shouldAnimate={!planThumbnailAnimated}
            />
          </>
        )}
      </div>
      {imageRow.combinedImages.length > 1 && (
        <p className="text-[11px] text-ink/50 pl-2 mb-1 select-none">
          cmd+click to select multiple
        </p>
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
            compact={compact}
          />
          <ChatInputField
            value={ui.value}
            inputRef={ui.inputRef}
            placeholder={placeholder}
            disabled={disabled || isBusy}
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
            compact={compact}
          />
        </motion.div>
      </div>
      <MentionSearchModal
        isOpen={ui.searchModalOpen}
        onClose={ui.closeSearchModal}
        onSelect={ui.handleModalSelect}
        triggerType={ui.searchModalType}
        assets={assets}
        integrations={integrations}
        products={products}
      />
    </>
  );
}
