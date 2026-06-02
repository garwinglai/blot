"use client";

import { useState, useCallback } from "react";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB (match api/assets/upload)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "application/pdf"];

export default function useChatInputDrop({
  inputRef,
  draftImages,
  setDraftImages,
  onUploadFile,
  onImagesAdded,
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
            setDraftImages((prev) =>
              prev.some((i) => i.id === asset.id) ? prev : [...prev, { id: asset.id, url: asset.url, name }]
            );
            onImagesAdded?.(asset.id);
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

        // Research drop — a competitor ad/post card dragged from the Research
        // panel. Its image lives on Meta's CDN behind a signed, expiring url, so
        // we fetch the bytes through our same-origin proxy (defeats CORS + ad
        // blockers) and upload them for a durable url the backend can refetch —
        // the same path a local file drop takes. Attached as a reference image,
        // no mention (it's not one of the user's named assets/products).
        if (parsed.source === "research" && parsed.fetchUrl && onUploadFile) {
          if (draftImages.some((i) => i.researchId === parsed.id)) return;
          try {
            setIsUploadingDrop(true);
            const resp = await fetch(parsed.fetchUrl);
            if (!resp.ok) throw new Error("Could not load that image");
            const blob = await resp.blob();
            const mime = blob.type || "image/jpeg";
            const ext = (mime.split("/")[1] || "jpg").replace("svg+xml", "svg").replace("jpeg", "jpg");
            const safe = (parsed.name || "reference").replace(/[^a-z0-9-_]+/gi, "-").slice(0, 40) || "reference";
            const file = new File([blob], `${safe}.${ext}`, { type: mime });
            const asset = await onUploadFile(file);
            if (asset) {
              setDraftImages((prev) =>
                prev.some((i) => i.id === asset.id)
                  ? prev
                  : [...prev, { id: asset.id, url: asset.url, name: asset.file_name || file.name, researchId: parsed.id }]
              );
              onImagesAdded?.(asset.id);
              inputRef.current?.focus();
            }
          } catch (err) {
            alert(err.message || "Could not add that image");
          } finally {
            setIsUploadingDrop(false);
          }
          return;
        }

        // Product drop — add all of the product's images to the row. No text
        // token: the thumbnails in the row are the reference (grounding is
        // recovered from the attached images at submit time).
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
            onImagesAdded?.(productImages.map((i) => i.id));
          }
          inputRef.current?.focus();
          return;
        }

        // Single asset drop — add the thumbnail to the row. No text token: the
        // thumbnail is the reference (grounding recovered at submit time).
        const { id, url, name } = parsed;
        if (!url || !name) return;
        setDraftImages((prev) => (prev.some((i) => i.id === id) ? prev : [...prev, { id, url, name }]));
        onImagesAdded?.(id);
        inputRef.current?.focus();
      } catch (_) {}
    },
    [setDraftImages, onUploadFile, draftImages, onImagesAdded]
  );

  return { isDragOver, isUploadingDrop, handleDragOver, handleDragLeave, handleDrop };
}
