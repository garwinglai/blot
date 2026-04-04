"use client";

import { useState, useCallback } from "react";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB (match api/assets/upload)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "application/pdf"];

export default function useChatInputDrop({
  value,
  setValue,
  inputRef,
  pendingCursorRef,
  draftImages,
  setDraftImages,
  onUploadFile,
  onAssetMentionInserted,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadingDrop, setIsUploadingDrop] = useState(false);

  const handleDragOver = useCallback((e) => {
    if (e.dataTransfer.types?.includes("application/json") || e.dataTransfer.types?.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback(() => setIsDragOver(false), []);

  const handleDrop = useCallback(
    async (e) => {
      e.preventDefault();
      setIsDragOver(false);

      const files = e.dataTransfer.files;
      if (files?.length > 0 && onUploadFile) {
        const file = files[0];
        if (!ALLOWED_TYPES.includes(file.type)) {
          alert("Invalid file type. Allowed: JPG, PNG, GIF, WebP, SVG, PDF");
          return;
        }
        if (file.size > MAX_FILE_SIZE) {
          alert("File size exceeds 10MB limit");
          return;
        }
        try {
          setIsUploadingDrop(true);
          const asset = await onUploadFile(file);
          if (asset) {
            const name = asset.file_name || file.name;
            const isInDraft = draftImages.some((i) => i.id === asset.id);
            const mentionStillInText = isInDraft && value.includes(`#${name}`);
            const shouldInsertMention = !isInDraft || !mentionStillInText;
            setDraftImages((prev) =>
              prev.some((i) => i.id === asset.id) ? prev : [...prev, { id: asset.id, url: asset.url, name }]
            );
            if (shouldInsertMention) {
              onAssetMentionInserted?.(asset.id, name);
              const cursorPos = inputRef.current?.selectionStart ?? value.length;
              const before = value.slice(0, cursorPos);
              const after = value.slice(cursorPos);
              const needsSpace = before.length > 0 && !before.endsWith(" ");
              const inserted = `${needsSpace ? " " : ""}#${name} `;
              const newValue = `${before}${inserted}${after}`;
              pendingCursorRef.current = cursorPos + inserted.length;
              setValue(newValue);
            }
            inputRef.current?.focus();
          }
        } catch (err) {
          alert(err.message || "Failed to upload file");
        } finally {
          setIsUploadingDrop(false);
        }
        return;
      }

      const json = e.dataTransfer.getData("application/json");
      if (!json) return;
      try {
        const parsed = JSON.parse(json);

        // Product drop — insert @ProductTitle and add all images as a group
        if (parsed.type === "product" && parsed.title) {
          const title = parsed.title;
          const productImages = (parsed.images || []).map((img) => ({
            id: img.id,
            url: img.url,
            name: img.name,
            productId: parsed.productId,
            productTitle: title,
          }));
          if (productImages.length > 0) {
            setDraftImages((prev) => {
              const existingIds = new Set(prev.map((i) => i.id));
              const newImgs = productImages.filter((i) => !existingIds.has(i.id));
              return newImgs.length > 0 ? [...prev, ...newImgs] : prev;
            });
          }
          const mention = `@${title}`;
          if (!value.includes(mention)) {
            const cursorPos = inputRef.current?.selectionStart ?? value.length;
            const before = value.slice(0, cursorPos);
            const after = value.slice(cursorPos);
            const needsSpace = before.length > 0 && !before.endsWith(" ");
            const inserted = `${needsSpace ? " " : ""}${mention} `;
            pendingCursorRef.current = cursorPos + inserted.length;
            setValue(`${before}${inserted}${after}`);
          }
          inputRef.current?.focus();
          return;
        }

        // Single asset drop
        const { id, url, name } = parsed;
        if (!url || !name) return;
        const isInDraft = draftImages.some((i) => i.id === id);
        const mentionStillInText = isInDraft && value.includes(`#${name}`);
        const shouldInsertMention = !isInDraft || !mentionStillInText;
        setDraftImages((prev) => (prev.some((i) => i.id === id) ? prev : [...prev, { id, url, name }]));
        if (shouldInsertMention) {
          onAssetMentionInserted?.(id, name);
          const cursorPos = inputRef.current?.selectionStart ?? value.length;
          const before = value.slice(0, cursorPos);
          const after = value.slice(cursorPos);
          const needsSpace = before.length > 0 && !before.endsWith(" ");
          const inserted = `${needsSpace ? " " : ""}#${name} `;
          const newValue = `${before}${inserted}${after}`;
          pendingCursorRef.current = cursorPos + inserted.length;
          setValue(newValue);
        }
        inputRef.current?.focus();
      } catch (_) {}
    },
    [value, setValue, setDraftImages, onUploadFile, draftImages, onAssetMentionInserted]
  );

  return { isDragOver, isUploadingDrop, handleDragOver, handleDragLeave, handleDrop };
}
