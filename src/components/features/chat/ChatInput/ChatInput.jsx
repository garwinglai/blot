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
import ChatInputLockOverlay from "./components/ChatInputLockOverlay";
import { findUnresolvedMentions } from "./utils/resolveMentions";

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
  assets = [],
  products = [],
  disabled = false,
  isLoading = false,
  placeholder = null,
  prefillText = null,
  onPrefillConsumed = null,
  onUploadFile = null,
  compact = false,
  /**
   * What the lock overlay says while `disabled` is set. Its presence is what
   * turns a disabled composer into an EXPLAINED one — see ChatInputLockOverlay.
   * Without it `disabled` still works and simply looks inert, which is right for
   * the transient cases (an upload in flight) and wrong for the welcome
   * tutorial, where the composer is shut for several minutes on purpose.
   */
  lockLabel = null,
  /**
   * Turns the lock overlay into the unlock button. Only the welcome tutorial's
   * final step passes it — see ChatInputLockOverlay.
   */
  onUnlock = null,
  // Rendered right-aligned on the same row as the image thumbnails, so the
  // View Draft pill sits inline with draft images instead of stacked above
  // the composer.
  composerPills = null,
  /**
   * A node slotted BETWEEN the thumbnail row and the input box.
   *
   * ⚠️ THE POSITION IS THE POINT, WHICH IS WHY THIS IS A SLOT AND NOT SOMETHING
   * THE CALLER STACKS ABOVE <ChatInput>. The thumbnail row belongs to the
   * composer — it is the images this message will carry — so anything rendered
   * above ChatInput lands above that row and reads as a third, unrelated band.
   * The welcome tutorial's suggestions sit here instead: below the images, hard
   * against the box they type into.
   */
  aboveInput = null,
}) {
  const { openPanel, adToCopy, clearAdToCopy } = useWorkspace();
  // Theme-aware via CSS custom properties — no isDark branch, so nothing here
  // can differ between the server render and hydration. See constants/glowColors.
  const glowColors = GLOW_COLORS;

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
    adToCopy,
    clearAdToCopy,
    // Enter can't submit mid-reply; Esc stops the stream instead.
    isLoading,
    onStop: onAbort,
  });

  const imageRow = useChatImageRow({
    draftImages: ui.draftImages,
    setValue: ui.setValue,
    setDraftImages: ui.setDraftImages,
    activeImageIds: ui.activeImageIds,
    setActiveImageIds: ui.setActiveImageIds,
    multiSelectOrder: ui.multiSelectOrder,
    setMultiSelectOrder: ui.setMultiSelectOrder,
    insertAssetMention: ui.insertAssetMention,
    removeAssetMention: ui.removeAssetMention,
  });

  // Auto-focus input when streaming finishes (isLoading: true→false) so the
  // user can start typing immediately. Double-RAF lets the post-stream renders
  // (assistant bubble, ApprovalCards, scroll-to-bottom) settle first, otherwise
  // a layout shift can steal focus right after we set it. preventScroll keeps
  // the message list where it is instead of yanking the textarea into view.
  const prevLoadingRef = useRef(isLoading);
  useEffect(() => {
    if (prevLoadingRef.current && !isLoading) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => ui.inputRef.current?.focus({ preventScroll: true }))
      );
    }
    prevLoadingRef.current = isLoading;
  }, [isLoading]);

  const ringClass = ui.isDragOver || ui.isUploadingDrop ? "ring-2 ring-plum/50 ring-inset" : "";
  // isBusy ONLY drives the brief scale-down animation. The textarea is NOT
  // disabled by it — users must be able to type during a stream so the
  // orchestration's queue can pick up the next message. Drag/upload still
  // disables the textarea because the user can't safely type during a drop.
  const isBusy = ui.isSubmitting || ui.isUploadingDrop;

  // The image row IS a valid catalog for mention resolution: a `#name` token for
  // an image sitting in the row must render resolved (glow, not an "unmatched"
  // warning) even before the assets SWR list catches a just-dropped upload. Union
  // the catalog with the row so freshly added images resolve immediately.
  const mentionAssets = useMemo(() => {
    const byId = new Map();
    for (const a of assets) byId.set(a.id, a);
    for (const i of ui.draftImages) {
      if (!i.productId && !i.productTitle && i.name && !byId.has(i.id)) {
        byId.set(i.id, { id: i.id, name: i.name });
      }
    }
    return Array.from(byId.values());
  }, [assets, ui.draftImages]);

  const unresolvedMentions = useMemo(
    () => findUnresolvedMentions(ui.value, { products, assets: mentionAssets }),
    [ui.value, products, mentionAssets]
  );
  const showUnresolvedHint = unresolvedMentions.length > 0 && !ui.trigger;

  // Keep the row's bottom margin off when it has nothing in it, so an empty
  // composer doesn't carry a phantom 12px gap above it.
  const hasRowContent = imageRow.combinedImages.length > 0 || !!composerPills;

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
      {/* ⚠️ data-composer-anchor IS READ FROM ANOTHER TREE. The Research panel's
          fly-to-chat animation measures this row to know where the clicked ad is
          going — the two components share no ancestor short of the workspace, and
          a DOM attribute is a cheaper contract than threading a ref through it.
          Nothing depends on the animation, so a rename degrades to no flight. */}
      <div
        data-composer-anchor
        className={`flex items-center justify-between gap-3 ${
          hasRowContent ? "mb-3" : ""
        }`}
      >
        {/* min-w-0 all the way down: without it the thumbnail strip's intrinsic
            width wins the flex negotiation and pushes View Draft off the row
            instead of letting the strip shrink and scroll. */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="min-w-0">
            <ChatImageRow
              images={imageRow.combinedImages}
              activeImageIds={imageRow.activeImageIds}
              multiSelectOrder={imageRow.multiSelectOrder}
              onThumbnailClick={imageRow.handleThumbnailClick}
              onRemove={imageRow.handleRemoveDraft}
              getSelectionNumber={imageRow.getSelectionNumber}
            />
          </div>
          {imageRow.combinedImages.length > 0 && (
            <p className="text-[11px] text-ink/50 select-none whitespace-nowrap shrink-0">
              Click to tag
            </p>
          )}
        </div>
        {/* ⚠️ CAPPED AND ALLOWED TO WRAP, because this used to hold exactly one pill and now
            holds up to two. shrink-0 keeps a pill from ever being squashed at ordinary widths;
            the cap is what lets the second one drop to its own line instead of running off the
            row in a narrow chat column with a panel open beside it. */}
        {composerPills && (
          <div className="flex items-center justify-end gap-2 shrink-0 flex-wrap max-w-[70%]">
            {imageRow.combinedImages.length > 0 && (
              <span className="w-px h-6 bg-ink/10" aria-hidden="true" />
            )}
            {composerPills}
          </div>
        )}
      </div>
      {aboveInput}
      <div className="relative" ref={ui.containerRef}>
        {/* Rotating rainbow clipped to a thin ring: the glow fills this layer,
            but a content-box mask punches out the center so only the ~2px
            border paints, hugging the input edge instead of spilling a halo. */}
        <motion.div
          className="absolute -inset-[1.5px] p-[2px] pointer-events-none"
          animate={{ scale: isBusy ? 0.98 : 1 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          style={{
            borderRadius: "12px 12px 12px 0",
            WebkitMask:
              "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
            WebkitMaskComposite: "xor",
            maskComposite: "exclude",
          }}
        >
          <GlowEffect colors={glowColors} mode="rotate" blur="none" duration={5} style={{ borderRadius: "12px 12px 12px 0" }} />
        </motion.div>
        <motion.div
          /* ⚠️ NO `opacity-60` WHEN THE OVERLAY IS UP. Dimming the whole box AND
             covering it made the lock read as a broken control rather than as a
             closed one, and it dimmed the overlay's own text along with it. The
             rainbow ring keeps turning either way, deliberately: the composer is
             what the walkthrough is heading toward. */
          className={`relative bg-coal flex flex-col-reverse border border-slate/50 ${ringClass} ${
            disabled && !lockLabel ? "opacity-60" : ""
          } ${compact ? "px-4 pt-3 pb-2" : "px-6 pt-4 pb-3"}`}
          animate={{ scale: isBusy ? 0.98 : 1 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          style={{ borderRadius: "12px 12px 12px 0" }}
          /* ⚠️ DROPPING IS DISABLED TOO, NOT JUST TYPING. `disabled` already
             stopped submit (useChatInput) but the drop zone stayed live, so a
             composer locked by the welcome tutorial would still accept an image,
             upload it, and write a mention into a textarea nobody can send. */
          onDragOver={disabled ? undefined : ui.handleDragOver}
          onDragLeave={disabled ? undefined : ui.handleDragLeave}
          onDrop={disabled ? undefined : ui.handleDrop}
        >
          {disabled && lockLabel && <ChatInputLockOverlay label={lockLabel} onUnlock={onUnlock} />}
          <ChatInputUploadOverlay isUploading={ui.isUploadingDrop} kind={ui.uploadKind} />
          <ChatInputToolbar
            modelSelections={{
              chat: ui.modelPrefs.selectionFor("chat"),
              image: ui.modelPrefs.selectionFor("image"),
              video: ui.modelPrefs.selectionFor("video"),
            }}
            // Pinning a model is also what turns Auto off for that category.
            onSelectModel={ui.modelPrefs.setModel}
            onToggleModelAuto={ui.modelPrefs.toggleAuto}
            onSubmit={ui.handleSubmit}
            canSubmit={ui.canSubmit}
            isStreaming={isLoading}
            onAbort={onAbort}
            onInsertTrigger={ui.insertTrigger}
            compact={compact}
          />
          <ChatInputField
            value={ui.value}
            inputRef={ui.inputRef}
            placeholder={effectivePlaceholder}
            /* ⚠️ THE CALLER'S `disabled` REACHES THE TEXTAREA NOW. It only ever
               reached handleSubmit before, which is right for "cannot send" and
               wrong for "cannot type" — the welcome tutorial locks the composer
               and a lockable-looking box that still accepts keystrokes and then
               swallows Enter is worse than no lock at all. */
            disabled={disabled || ui.isUploadingDrop}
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
            assets={mentionAssets}
            compact={compact}
          />
        </motion.div>
      </div>
      {showUnresolvedHint && (
        <p className="text-[11px] text-apricot/80 mt-1.5 px-1 select-none">
          Couldn't match {unresolvedMentions.map((m) => `${m.char}${m.label}`).join(", ")} in your catalog. Type{" "}
          <code className="text-apricot/90 bg-apricot/10 px-1 rounded">@</code> to pick a product or{" "}
          <code className="text-apricot/90 bg-apricot/10 px-1 rounded">#</code> for a creative — or remove the token.
        </p>
      )}
      <MentionSearchModal
        isOpen={ui.searchModalOpen}
        onClose={ui.closeSearchModal}
        onCommit={ui.handleModalCommit}
        triggerType={ui.searchModalType}
        assets={assets}
        products={products}
      />
    </>
  );
}
