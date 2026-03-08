"use client";

import { useMemo, useState, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import CollapsedStrip from "./CollapsedStrip";
import ExpandedPanel from "./ExpandedPanel";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml"];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

export default function WorkspacePanel({
  images,
  focusedImage,
  focusedId,
  isExpanded,
  onFocusImage,
  onExpand,
  onCollapse,
  onUploadFile,
  onAddImage,
  assets = [],
  hasPlan = false,
  onViewPlan,
  onSelectImageForChat,
  onDeleteImage,
  onSaveToAssets,
}) {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = useCallback((e) => {
    if (e.dataTransfer.types?.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback(() => setIsDragOver(false), []);

  const handleDrop = useCallback(async (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !onUploadFile || !onAddImage) return;
    if (!ALLOWED_TYPES.includes(file.type)) return;
    if (file.size > MAX_FILE_SIZE) return;
    try {
      const asset = await onUploadFile(file);
      if (asset) {
        onAddImage({ id: asset.id, url: asset.url, name: asset.file_name || file.name, source: "user" });
      }
    } catch (_) {}
  }, [onUploadFile, onAddImage]);

  const { nameById, nameByUrl } = useMemo(() => {
    const list = assets || [];
    return {
      nameById: Object.fromEntries(list.map((a) => [a.id, a.name])),
      nameByUrl: Object.fromEntries(list.filter((a) => a.url).map((a) => [a.url, a.name])),
    };
  }, [assets]);

  const isOriginalAsset = (img) => !!(nameById[img.id] || nameByUrl[img?.url]);

  const getDisplayName = (img) =>
    nameById[img.id] ?? nameByUrl[img?.url] ?? img?.name ?? "Image";

  if (images.length === 0 && !hasPlan) return null;

  return (
    <AnimatePresence mode="wait">
      <motion.aside
        key={isExpanded ? "expanded" : "collapsed"}
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 20 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className={`shrink-0 self-center max-h-full bg-paper/70 backdrop-blur-md border rounded-2xl shadow-sm overflow-hidden ${
          isDragOver ? "border-plum/50 ring-2 ring-plum/30" : "border-slate/20"
        } ${isExpanded ? "w-80 h-[560px]" : "w-[88px]"}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isExpanded ? (
          <ExpandedPanel
            images={images}
            focusedImage={focusedImage}
            focusedId={focusedId}
            onFocusImage={onFocusImage}
            onCollapse={onCollapse}
            getDisplayName={getDisplayName}
            onSelectImageForChat={onSelectImageForChat}
            onDeleteImage={onDeleteImage}
            onSaveToAssets={onSaveToAssets}
            isOriginalAsset={isOriginalAsset}
          />
        ) : (
          <CollapsedStrip
            images={images}
            focusedId={focusedId}
            onFocusImage={onFocusImage}
            onExpand={onExpand}
            hasPlan={hasPlan}
            onViewPlan={onViewPlan}
          />
        )}
      </motion.aside>
    </AnimatePresence>
  );
}
