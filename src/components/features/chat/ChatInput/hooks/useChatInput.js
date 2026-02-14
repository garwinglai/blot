"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useImageWorkspace } from "@/contexts/ImageWorkspaceContext";
import { useMentions } from "./useMentions";
import useChatInputDrop from "./useChatInputDrop";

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
  const { addImage, syncDraftImages } = useImageWorkspace();
  const { isDragOver, isUploadingDrop, handleDragOver, handleDragLeave, handleDrop } = useChatInputDrop({
    value,
    setValue,
    inputRef,
    pendingCursorRef,
    draftImages,
    setDraftImages,
    onUploadFile,
  });

  useEffect(() => {
    syncDraftImages?.(draftImages);
  }, [draftImages, syncDraftImages]);

  useEffect(() => {
    if (prefillText) {
      setValue(prefillText);
      onPrefillConsumed?.();
      inputRef.current?.focus();
    }
  }, [prefillText, onPrefillConsumed]);

  const resizeTextarea = useCallback(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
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
    if (!value.trim() || isSubmitting || disabled) return;
    const messageContent = value;
    setValue("");
    resetMentions();
    setIsSubmitting(true);
    const imageUrls = draftImages.map((i) => i.url);
    draftImages.forEach((img) => addImage({ ...img, source: "user" }));
    setDraftImages([]);
    try {
      await onSubmit(messageContent, { ...selectedMentions }, autoMode ? "auto" : selectedModel, aspectRatio, imageUrls);
    } finally {
      setIsSubmitting(false);
    }
  }, [value, draftImages, isSubmitting, disabled, selectedMentions, autoMode, selectedModel, aspectRatio, onSubmit, addImage, resetMentions]);

  const handleKeyDown = useCallback(
    (e) => {
      const handled = mentionKeyDown(e);
      if (handled?.select) {
        setValue(selectOption(handled.select, value, trigger.triggerIndex));
        setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }
      if (handled) return;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [mentionKeyDown, selectOption, value, trigger, handleSubmit]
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

  const handleOptionSelect = useCallback(
    (option) => {
      if (option.type === "asset" && option.url) {
        setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label }]));
      }
      setValue(selectOption(option, value, trigger.triggerIndex));
      pendingCursorRef.current = trigger.triggerIndex + 1 + (option.label?.length ?? 0) + 1;
      inputRef.current?.focus();
    },
    [value, trigger, selectOption]
  );

  const handleModalSelect = useCallback(
    (option) => {
      if (option.type === "asset" && option.url) {
        setDraftImages((prev) => (prev.some((i) => i.id === option.id) ? prev : [...prev, { id: option.id, url: option.url, name: option.label }]));
      }
      const triggerChar = option.type === "asset" ? "@" : "/";
      if (trigger) {
        setValue(selectOption(option, value, trigger.triggerIndex));
        pendingCursorRef.current = trigger.triggerIndex + 1 + (option.label?.length ?? 0) + 1;
      } else {
        const cursorPos = inputRef.current?.selectionStart ?? value.length;
        const before = value.slice(0, cursorPos);
        const after = value.slice(cursorPos);
        const inserted = `${before.length > 0 && !before.endsWith(" ") ? " " : ""}${triggerChar}${option.label} `;
        setValue(`${before}${inserted}${after}`);
        pendingCursorRef.current = cursorPos + inserted.length;
      }
      setSearchModalOpen(false);
      inputRef.current?.focus();
    },
    [value, trigger, selectOption]
  );

  const openSearchModal = useCallback((type) => {
    setSearchModalType(type);
    setSearchModalOpen(true);
  }, []);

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
    canSubmit: !!value.trim() && !isSubmitting && !disabled,
  };
}
