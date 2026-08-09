"use client";

import { useState, useCallback } from "react";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB (match api/assets/upload)
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "application/pdf"];
// Videos take a different route (signed URL -> `videos` bucket -> finalize), so
// they get their own ceiling. onUploadFile routes by type; see useChatOrchestration.
const MAX_VIDEO_DROP_SIZE = 100 * 1024 * 1024; // 100MB (match api/assets/video-upload-url)
const VIDEO_EXTS = ["mp4", "mov", "webm"];

// Some browsers report an empty `file.type` for .mov, so fall back to extension.
function isVideoDrop(file) {
  if ((file.type || "").startsWith("video/")) return true;
  return VIDEO_EXTS.includes((file.name?.split(".").pop() ?? "").toLowerCase());
}

export default function useChatInputDrop({
  inputRef,
  draftImages,
  setDraftImages,
  onUploadFile,
  onInsertAssetMention,
  onInsertProductMention,
}) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadingDrop, setIsUploadingDrop] = useState(false);
  // What's being uploaded, so the overlay can name it. "file" covers the PDF
  // case, where neither "image" nor "video" is honest.
  const [uploadKind, setUploadKind] = useState("image");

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
        const isVideo = isVideoDrop(file);
        if (!isVideo && !ALLOWED_TYPES.includes(file.type)) {
          alert("Invalid file type. Allowed: JPG, PNG, GIF, WebP, SVG, PDF, MP4, MOV, WebM");
          return;
        }
        if (isVideo ? file.size > MAX_VIDEO_DROP_SIZE : file.size > MAX_FILE_SIZE) {
          alert(isVideo ? "Video exceeds the 100MB limit" : "File size exceeds 10MB limit");
          return;
        }
        try {
          setUploadKind(isVideo ? "video" : file.type === "application/pdf" ? "file" : "image");
          setIsUploadingDrop(true);
          // onUploadFile routes by media type: a video goes to the `videos`
          // bucket via the signed-URL flow and is saved to the user's library
          // just like an image, so it's there for later reuse.
          const asset = await onUploadFile(file);
          if (asset) {
            const name = asset.file_name || file.name;
            setDraftImages((prev) =>
              prev.some((i) => i.id === asset.id)
                ? prev
                : [...prev, { id: asset.id, url: asset.url, name, isVideo }]
            );
            onInsertAssetMention?.(name);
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
        // panel. This is REFERENCE ONLY: the user is about to ask for an ad like
        // it, not adding a competitor's creative to their own library. So the
        // bytes go to /api/chat/reference-upload, which stores them WITHOUT an
        // `assets` row — nothing shows up in the Assets panel, and saving stays
        // an explicit click (the Research panel's bookmark).
        //
        // We still fetch through our same-origin proxy (defeats CORS + ad
        // blockers) and still need a stored copy rather than the raw Meta CDN
        // url: the image models fetch reference urls themselves, and Meta's are
        // signed and expire within days.
        if (parsed.source === "research" && parsed.fetchUrl) {
          if (draftImages.some((i) => i.researchId === parsed.id)) return;
          try {
            setUploadKind("image");
            setIsUploadingDrop(true);
            const resp = await fetch(parsed.fetchUrl);
            if (!resp.ok) throw new Error("Could not load that image");
            const blob = await resp.blob();
            const mime = blob.type || "image/jpeg";
            const ext = (mime.split("/")[1] || "jpg").replace("jpeg", "jpg");
            const base = (parsed.name || "reference").replace(/[^a-z0-9-_]+/gi, "-").slice(0, 40) || "reference";
            // The row's #name token is what selects an image at submit, so two
            // ads from the same brand can't share a name. Suffix only on an
            // actual collision to keep the common case clean.
            const name = draftImages.some((i) => i.name === `${base}.${ext}`)
              ? `${base}-${String(parsed.id).slice(-4)}.${ext}`
              : `${base}.${ext}`;
            const form = new FormData();
            form.append("file", new File([blob], name, { type: mime }));
            const up = await fetch("/api/chat/reference-upload", { method: "POST", body: form });
            const data = await up.json();
            if (!up.ok || !data?.url) throw new Error(data?.error || "Could not add that image");
            setDraftImages((prev) =>
              prev.some((i) => i.researchId === parsed.id)
                ? prev
                // isReference keeps this out of the asset-id plumbing at submit:
                // the id below is synthetic (row identity only), not a library row.
                : [...prev, { id: `ref:${parsed.id}`, url: data.url, name, researchId: parsed.id, isReference: true }]
            );
            onInsertAssetMention?.(name);
            inputRef.current?.focus();
          } catch (err) {
            alert(err.message || "Could not add that image");
          } finally {
            setIsUploadingDrop(false);
          }
          return;
        }

        // Product drop — insert an inline @ProductTitle mention token, NOT a
        // thumbnail. ChatImageRow is assets-only; the server resolves the
        // product's image from the mention for the image tools, and the product
        // is not counted as a user-supplied creative.
        if (parsed.type === "product" && parsed.title) {
          onInsertProductMention?.(parsed.title);
          inputRef.current?.focus();
          return;
        }

        // Single asset drop — add the thumbnail to the row and drop a #name
        // token so it's referenced and highlighted (the row derives its
        // highlight from the token).
        const { id, url, name, isVideo } = parsed;
        if (!url || !name) return;
        setDraftImages((prev) =>
          prev.some((i) => i.id === id) ? prev : [...prev, { id, url, name, isVideo: !!isVideo }],
        );
        onInsertAssetMention?.(name);
        inputRef.current?.focus();
      } catch (_) {}
    },
    [setDraftImages, onUploadFile, draftImages, onInsertAssetMention, onInsertProductMention, inputRef]
  );

  return { isDragOver, isUploadingDrop, uploadKind, handleDragOver, handleDragLeave, handleDrop };
}
