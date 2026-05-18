"use client";

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { useMentions } from "./useMentions";
import useChatInputDrop from "./useChatInputDrop";
import { resolveMentionsFromText } from "../utils/resolveMentions";

/**
 * Replace #oldName with #newName in text, as whole mention tokens only.
 */
function replaceAssetMention(text, oldName, newName) {
  if (!oldName || oldName === newName) return text;
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`#${escaped}(?=\\s|$)`, "g"), `#${newName}`);
}

/**
 * SessionStorage key for the per-conversation typed-but-unsent draft.
 * Includes "new" as a fallback for the not-yet-created conversation case so a
 * draft typed at the IdleView survives a tab focus loss.
 */
const draftKeyFor = (id) => `blot:draft:${id || "new"}`;

export default function useChatInput({
  conversationId = null,
  onSubmit,
  assets,
  products,
  disabled,
  prefillText,
  onPrefillConsumed,
  onUploadFile,
  onAddNew,
}) {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [selectedModel, setSelectedModel] = useState("auto");
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchModalType, setSearchModalType] = useState(null);
  const [dropdownLeft, setDropdownLeft] = useState(0);
  const [draftImages, setDraftImages] = useState([]);
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const pendingCursorRef = useRef(null);
  const insertedAssetMentionsRef = useRef(new Map());

  // Draft persistence refs. activeIdRef tracks which conversation the current
  // value+draftImages belong to so the debounced writer writes to the right
  // key even mid-switch. writeTimerRef holds the pending debounce timeout.
  const activeIdRef = useRef(conversationId);
  const writeTimerRef = useRef(null);
  const skipNextWriteRef = useRef(false);

  const {
    trigger,
    options,
    hasMore,
    highlightedIndex,
    setHighlightedIndex,
    selectedMentions,
    handleInputChange,
    selectOption,
    handleKeyDown: mentionKeyDown,
    resetMentions,
    pruneMentionsFromText,
  } = useMentions({ assets, products });

  const recordAssetMention = useCallback((assetId, name) => {
    insertedAssetMentionsRef.current.set(assetId, name);
  }, []);

  const { isDragOver, isUploadingDrop, handleDragOver, handleDragLeave, handleDrop } = useChatInputDrop({
    value,
    setValue,
    inputRef,
    pendingCursorRef,
    draftImages,
    setDraftImages,
    onUploadFile,
    onAssetMentionInserted: recordAssetMention,
  });

  // Prune draftImages when their mention is deleted from the input text
  // Product images: pruned when @ProductTitle is removed
  // Asset images: pruned when #assetname is removed
  useEffect(() => {
    if (draftImages.length === 0) return;
    setDraftImages((prev) => {
      const kept = prev.filter((img) => {
        if (img.productTitle) {
          return value.includes(`@${img.productTitle}`);
        }
        return value.includes(`#${img.name}`);
      });
      return kept.length === prev.length ? prev : kept;
    });
  }, [value]);

  // Prune selectedMentions on every text change. Without this, deleting an
  // @-mention from the input leaves a stale id in state, so submit sends the
  // wrong product (the one originally picked, not the one currently in text).
  useEffect(() => {
    pruneMentionsFromText(value);
  }, [value, pruneMentionsFromText]);

  // ── Per-conversation draft persistence ─────────────────────────────────
  // ChatInput is NOT remounted on conversation switch (PersistentChatPanel
  // doesn't re-key it), so this effect handles the swap: flush the previous
  // id's pending write, clear local state, then load the new id's draft.
  // Runs once on mount too (initial conversationId may be null or a real id).
  useEffect(() => {
    // Flush any debounced write for the previous id BEFORE switching.
    if (writeTimerRef.current !== null) {
      clearTimeout(writeTimerRef.current);
      writeTimerRef.current = null;
      // Synchronously persist whatever was in flight so it lands under the
      // OLD key, not the NEW one.
      const prevId = activeIdRef.current;
      const payload = JSON.stringify({
        text: value,
        draftImages: draftImages.map((i) => ({
          id: i.id, url: i.url, name: i.name,
          productId: i.productId, productTitle: i.productTitle,
        })),
      });
      try {
        if (value || draftImages.length > 0) sessionStorage.setItem(draftKeyFor(prevId), payload);
        else sessionStorage.removeItem(draftKeyFor(prevId));
      } catch {}
    }

    activeIdRef.current = conversationId;

    // Restore (or clear) for the new id. Mark skipNextWrite so the immediate
    // re-render from setValue/setDraftImages doesn't echo the same payload
    // back to sessionStorage as a no-op write.
    let restoredText = "";
    let restoredImages = [];
    try {
      const raw = sessionStorage.getItem(draftKeyFor(conversationId));
      if (raw) {
        const parsed = JSON.parse(raw);
        restoredText = typeof parsed?.text === "string" ? parsed.text : "";
        restoredImages = Array.isArray(parsed?.draftImages) ? parsed.draftImages : [];
      }
    } catch {}
    skipNextWriteRef.current = true;
    setValue(restoredText);
    setDraftImages(restoredImages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Debounced write — fires 200ms after the user stops typing.
  useEffect(() => {
    if (skipNextWriteRef.current) {
      skipNextWriteRef.current = false;
      return;
    }
    if (writeTimerRef.current !== null) clearTimeout(writeTimerRef.current);
    const idAtSchedule = activeIdRef.current;
    writeTimerRef.current = setTimeout(() => {
      writeTimerRef.current = null;
      try {
        if (value || draftImages.length > 0) {
          sessionStorage.setItem(
            draftKeyFor(idAtSchedule),
            JSON.stringify({
              text: value,
              draftImages: draftImages.map((i) => ({
                id: i.id, url: i.url, name: i.name,
                productId: i.productId, productTitle: i.productTitle,
              })),
            })
          );
        } else {
          sessionStorage.removeItem(draftKeyFor(idAtSchedule));
        }
      } catch {}
    }, 200);
    return () => {
      // Don't cancel the pending write here — the next render will reschedule
      // if value/draftImages changed. Cancellation lives in the conversation
      // switch effect to ensure the old id's data isn't lost.
    };
  }, [value, draftImages]);

  // Prefill always wins over the restored draft for the same tick. Declared
  // after the restore effect so React fires it second in mount order.
  useEffect(() => {
    if (prefillText) {
      setValue(prefillText);
      onPrefillConsumed?.();
      inputRef.current?.focus();
      handleInputChange(prefillText, prefillText.length);
    }
  }, [prefillText, onPrefillConsumed, handleInputChange]);

  // Auto-focus textarea on mount
  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  // Update #mentions in input when assets are renamed
  useEffect(() => {
    if (!assets?.length) return;
    const assetById = Object.fromEntries(assets.map((a) => [a.id, a]));
    const toReplace = [];
    for (const [assetId, insertedName] of insertedAssetMentionsRef.current) {
      const asset = assetById[assetId];
      if (asset && asset.name !== insertedName) {
        toReplace.push({ insertedName, newName: asset.name });
        insertedAssetMentionsRef.current.set(assetId, asset.name);
      }
    }
    if (toReplace.length > 0) {
      setValue((prev) => toReplace.reduce((t, { insertedName, newName }) => replaceAssetMention(t, insertedName, newName), prev));
    }
  }, [assets]);

  const MAX_TEXTAREA_HEIGHT = 112; // 4 rows at ~28px line height

  const resizeTextarea = useCallback(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, MAX_TEXTAREA_HEIGHT) + "px";
  }, []);

  // useLayoutEffect runs synchronously after DOM mutations, before paint, so
  // the textarea is never visible at a stale inline height. This matters after
  // Fast Refresh / HMR, where the DOM node persists with the prior session's
  // style.height — useEffect + rAF would let the user see that stale height
  // for several frames before correcting it.
  useLayoutEffect(() => {
    resizeTextarea();
  }, [value, resizeTextarea]);

  useEffect(() => {
    if (pendingCursorRef.current !== null && inputRef.current) {
      const basePos = pendingCursorRef.current;
      pendingCursorRef.current = null;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const el = inputRef.current;
          if (!el) return;
          const pos = Math.min(basePos, el.value?.length ?? 0);
          el.setSelectionRange(pos, pos);
        });
      });
    }
  }, [value]);

  useEffect(() => {
    if (trigger && options.length > 0) {
      requestAnimationFrame(() => {
        const triggerSpan = document.querySelector(".mention-trigger-char");
        const inputContainer = containerRef.current?.querySelector(".input-wrapper");
        if (triggerSpan && inputContainer) {
          const leftOffset = triggerSpan.getBoundingClientRect().left - inputContainer.getBoundingClientRect().left;
          setDropdownLeft(Math.min(Math.max(0, leftOffset), inputContainer.getBoundingClientRect().width - 192 - 1));
        }
      });
    }
  }, [trigger, value, options.length]);

  const handleSubmit = useCallback(() => {
    if ((!value.trim() && draftImages.length === 0) || disabled) return;
    const messageContent = value.trim() || (draftImages.length > 0 ? "Here are my product images." : "");

    // Resolve mentions from the *final* text, not from accumulated state.
    // State can hold ids the user already deleted from the text (@A → delete →
    // @B leaves both in state). Text is the ground truth — only ids whose
    // `@<title>` / `#<name>` token is actually present in the submitted
    // message survive.
    const resolvedMentions = resolveMentionsFromText(messageContent, { products, assets });

    // Clear the persisted draft for THIS conversation. Cancel any pending
    // debounced write first so it doesn't resurrect the just-sent draft.
    if (writeTimerRef.current !== null) {
      clearTimeout(writeTimerRef.current);
      writeTimerRef.current = null;
    }
    try { sessionStorage.removeItem(draftKeyFor(activeIdRef.current)); } catch {}

    setValue("");
    insertedAssetMentionsRef.current.clear();
    resetMentions();
    const productImages = draftImages.map((i) => ({ url: i.url, imageName: i.name || "Image" }));
    setDraftImages([]);

    // Brief visual feedback (scale animation). Released synchronously so the
    // textarea stays usable during the in-flight stream — orchestration owns
    // the stream lifecycle and the queue, awaiting here would lock the input
    // for the entire stream duration.
    setIsSubmitting(true);
    Promise.resolve()
      .then(() => onSubmit(messageContent, resolvedMentions, autoMode ? "auto" : selectedModel, null, null, productImages))
      .catch((err) => console.error("[ChatInput] submit failed:", err));
    setTimeout(() => setIsSubmitting(false), 150);
  }, [value, draftImages, disabled, products, assets, autoMode, selectedModel, onSubmit, resetMentions]);

  const handleOptionSelect = useCallback(
    (option) => {
      if (option.type === "product") {
        // Pull all product images into draftImages as a group
        const productImages = (option.images || []).map((img) => ({
          id: img.id,
          url: img.url,
          name: img.name,
          productId: option.id,
          productTitle: option.label,
        }));
        // If product has no linked images but has a main image, use that
        if (productImages.length === 0 && option.url) {
          productImages.push({
            id: `product-${option.id}`,
            url: option.url,
            name: option.label,
            productId: option.id,
            productTitle: option.label,
          });
        }
        if (productImages.length > 0) {
          setDraftImages((prev) => {
            const existingIds = new Set(prev.map((i) => i.id));
            const newImages = productImages.filter((i) => !existingIds.has(i.id));
            return newImages.length > 0 ? [...prev, ...newImages] : prev;
          });
        }
      } else if (option.type === "asset") {
        if (option.url) {
          setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label }]));
        }
        insertedAssetMentionsRef.current.set(option.id, option.label);
      }
      const insertedLen = option.label?.length ?? 0;
      setValue(selectOption(option, value, trigger.triggerIndex));
      pendingCursorRef.current = trigger.triggerIndex + 1 + insertedLen + 1;
      inputRef.current?.focus();
    },
    [value, trigger, selectOption]
  );

  const openSearchModal = useCallback((type) => {
    setSearchModalType(type);
    setSearchModalOpen(true);
  }, []);

  const insertTrigger = useCallback((triggerChar) => {
    const el = inputRef.current;
    const cursorPos = el?.selectionStart ?? value.length;
    const before = value.slice(0, cursorPos);
    const after = value.slice(cursorPos);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const insertion = `${needsLeadingSpace ? " " : ""}${triggerChar}`;
    const newValue = `${before}${insertion}${after}`;
    const newCursor = cursorPos + insertion.length;
    setValue(newValue);
    pendingCursorRef.current = newCursor;
    handleInputChange(newValue, newCursor);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [value, handleInputChange]);

  const clearTriggerAndAddNew = useCallback((type) => {
    if (trigger) {
      const before = value.slice(0, trigger.triggerIndex);
      const after = value.slice(trigger.triggerIndex + 1 + (trigger.query?.length || 0));
      const cleaned = (before + after).trimEnd();
      setValue(cleaned);
      handleInputChange(cleaned, trigger.triggerIndex);
    }
    onAddNew?.(type);
  }, [trigger, value, onAddNew, handleInputChange]);

  const handleKeyDown = useCallback(
    (e) => {
      const handled = mentionKeyDown(e);
      if (handled?.select) {
        handleOptionSelect(handled.select);
        return;
      }
      if (handled?.showMore) {
        e.stopPropagation();
        openSearchModal(trigger?.type);
        return;
      }
      if (handled?.addNew) {
        clearTriggerAndAddNew(handled.addNew);
        return;
      }
      if (handled) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [mentionKeyDown, handleOptionSelect, handleSubmit, openSearchModal, trigger?.type, clearTriggerAndAddNew]
  );

  const handleChange = useCallback(
    (e) => {
      const newValue = e.target.value;
      setValue(newValue);
      handleInputChange(newValue, e.target.selectionStart);
      resizeTextarea();
    },
    [handleInputChange, resizeTextarea]
  );

  const handleModalSelect = useCallback(
    (option) => {
      if (option.type === "product") {
        const productImages = (option.images || []).map((img) => ({
          id: img.id,
          url: img.url,
          name: img.name,
          productId: option.id,
          productTitle: option.label,
        }));
        if (productImages.length === 0 && option.url) {
          productImages.push({
            id: `product-${option.id}`,
            url: option.url,
            name: option.label,
            productId: option.id,
            productTitle: option.label,
          });
        }
        if (productImages.length > 0) {
          setDraftImages((prev) => {
            const existingIds = new Set(prev.map((i) => i.id));
            const newImages = productImages.filter((i) => !existingIds.has(i.id));
            return newImages.length > 0 ? [...prev, ...newImages] : prev;
          });
        }
      } else if (option.type === "asset") {
        if (option.url) {
          setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label }]));
        }
        insertedAssetMentionsRef.current.set(option.id, option.label);
      }
      const triggerChar = option.type === "product" ? "@" : "#";
      const insertedLen = option.label?.length ?? 0;
      if (trigger) {
        setValue(selectOption(option, value, trigger.triggerIndex));
        pendingCursorRef.current = trigger.triggerIndex + 1 + insertedLen + 1;
      } else {
        const cursorPos = inputRef.current?.selectionStart ?? value.length;
        const before = value.slice(0, cursorPos);
        const after = value.slice(cursorPos);
        const text = `${triggerChar}${option.label}`;
        const inserted = `${before.length > 0 && !before.endsWith(" ") ? " " : ""}${text} `;
        setValue(`${before}${inserted}${after}`);
        pendingCursorRef.current = cursorPos + inserted.length;
      }
      setSearchModalOpen(false);
      inputRef.current?.focus();
    },
    [value, trigger, selectOption]
  );

  const closeSearchModal = useCallback(() => setSearchModalOpen(false), []);

  return {
    value,
    setValue,
    inputRef,
    containerRef,
    isSubmitting,
    isDragOver,
    isUploadingDrop,
    autoMode,
    setAutoMode,
    selectedModel,
    setSelectedModel,
    searchModalOpen,
    searchModalType,
    closeSearchModal,
    openSearchModal,
    dropdownLeft,
    trigger,
    options,
    hasMore,
    highlightedIndex,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleSubmit,
    handleKeyDown,
    handleChange,
    handleOptionSelect,
    handleModalSelect,
    onHighlightIndex: setHighlightedIndex,
    draftImages,
    setDraftImages,
    pendingCursorRef,
    clearTriggerAndAddNew,
    insertTrigger,
    canSubmit: (!!value.trim() || draftImages.length > 0) && !isSubmitting && !disabled,
  };
}
