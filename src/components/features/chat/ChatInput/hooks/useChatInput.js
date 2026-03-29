"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useMentions } from "./useMentions";
import useChatInputDrop from "./useChatInputDrop";

/**
 * Replace @oldName with @newName in text, as whole mention tokens only.
 */
function replaceAssetMention(text, oldName, newName) {
  if (!oldName || oldName === newName) return text;
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`@${escaped}(?=\\s|$)`, "g"), `@${newName}`);
}

export default function useChatInput({
  onSubmit,
  assets,
  integrations,
  disabled,
  prefillText,
  onPrefillConsumed,
  onUploadFile,
}) {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [selectedModel, setSelectedModel] = useState("auto");
  const [aspectRatio, setAspectRatio] = useState("square");
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchModalType, setSearchModalType] = useState(null);
  const [dropdownLeft, setDropdownLeft] = useState(0);
  const [draftImages, setDraftImages] = useState([]);
  const inputRef = useRef(null);
  const containerRef = useRef(null);
  const pendingCursorRef = useRef(null);
  const insertedAssetMentionsRef = useRef(new Map());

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
  } = useMentions({ assets, integrations });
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

  // Prune draftImages when their @mention is deleted from the input text
  useEffect(() => {
    if (draftImages.length === 0) return;
    setDraftImages((prev) => {
      const kept = prev.filter((img) => value.includes(`@${img.name}`));
      return kept.length === prev.length ? prev : kept;
    });
  }, [value]);

  useEffect(() => {
    if (prefillText) {
      setValue(prefillText);
      onPrefillConsumed?.();
      inputRef.current?.focus();
      if (prefillText.endsWith("@")) {
        handleInputChange(prefillText, prefillText.length);
      }
    }
  }, [prefillText, onPrefillConsumed, handleInputChange]);

  // Auto-focus textarea on mount
  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, []);

  // Update @mentions in input when assets are renamed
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

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => resizeTextarea());
    });
    return () => cancelAnimationFrame(id);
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

  const handleSubmit = useCallback(async () => {
    if ((!value.trim() && draftImages.length === 0) || isSubmitting || disabled) return;
    const messageContent = value.trim() || (draftImages.length > 0 ? "Here are my product images." : "");

    setValue("");
    insertedAssetMentionsRef.current.clear();
    resetMentions();
    setIsSubmitting(true);
    const productImages = draftImages.map((i) => ({ url: i.url, imageName: i.name || "Image" }));
    setDraftImages([]);
    try {
      await onSubmit(messageContent, { ...selectedMentions }, autoMode ? "auto" : selectedModel, aspectRatio, null, productImages);
    } finally {
      setIsSubmitting(false);
    }
  }, [value, draftImages, isSubmitting, disabled, selectedMentions, autoMode, selectedModel, aspectRatio, onSubmit, resetMentions]);

  const handleOptionSelect = useCallback(
    (option) => {
      if (option.type === "asset") {
        if (option.url) {
          setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label }]));
        }
        insertedAssetMentionsRef.current.set(option.id, option.label);
      } else if (option.type === "aspect") {
        setAspectRatio(option.id);
      }
      const insertedLen =
        option.type === "aspect"
          ? (option.insertText ?? `(${option.label})`).length
          : (option.label?.length ?? 0);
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
      if (handled) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [mentionKeyDown, handleOptionSelect, handleSubmit, openSearchModal, trigger?.type]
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
      if (option.type === "asset") {
        if (option.url) {
          setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label }]));
        }
        insertedAssetMentionsRef.current.set(option.id, option.label);
      } else if (option.type === "aspect") {
        setAspectRatio(option.id);
      }
      const insertedLen =
        option.type === "aspect"
          ? (option.insertText ?? `(${option.label})`).length
          : (option.label?.length ?? 0);
      const triggerChar = option.type === "asset" ? "@" : option.type === "aspect" ? "#" : "/";
      if (trigger) {
        setValue(selectOption(option, value, trigger.triggerIndex));
        pendingCursorRef.current = trigger.triggerIndex + 1 + insertedLen + 1;
      } else {
        const cursorPos = inputRef.current?.selectionStart ?? value.length;
        const before = value.slice(0, cursorPos);
        const after = value.slice(cursorPos);
        const text =
          option.type === "aspect"
            ? (option.insertText ?? `#${option.label}`)
            : `${triggerChar}${option.label}`;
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
    aspectRatio,
    setAspectRatio,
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
    canSubmit: (!!value.trim() || draftImages.length > 0) && !isSubmitting && !disabled,
  };
}
