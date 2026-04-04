"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { PhotoIcon } from "@heroicons/react/24/solid";
import { DndContext, PointerSensor, useSensor, useSensors, closestCenter, DragOverlay } from "@dnd-kit/core";
import useSWR from "swr";
import IntakeFooter from "./IntakeFooter";
import { ProductOrganizer, useProductGroups } from "./ProductOrganizer";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Product image intake card — single product, drag images from assets sidebar.
 */
export default function IntakeProductCard({
  images = [],
  onSelect,
  onSkip,
  onChatAbout,
  onUploadFile,
  disabled,
  onNext,
  onPrev,
  initialSelected,
  chatImages = [],
}) {
  const { data: allAssets } = useSWR("assets");
  const { activePanel, openPanel } = useWorkspace();

  useEffect(() => {
    if (activePanel !== "assets") openPanel("assets");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const displayImages = useMemo(() => {
    if (!allAssets?.length) return images;
    return allAssets
      .filter((a) => a.url && (a.file_type === "image" || a.type === "image"))
      .map((a) => ({ id: a.id, url: a.url, name: a.file_name || a.name || "Product", price_cents: a.price_cents ?? null, margin_percent: a.margin_percent ?? null }));
  }, [allAssets, images]);

  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
      if (e.key === "ArrowRight") { e.preventDefault(); onNext?.(); }
    },
    [disabled, onNext, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const [dragOver, setDragOver] = useState(false);
  const [activeImage, setActiveImage] = useState(null);
  const [droppedAssets, setDroppedAssets] = useState([]);
  const [imageStatus, setImageStatus] = useState(() => initialSelected?.imageStatus || {});

  const { groups, removeImage, addImageToGroup, autoFillProductName, buildProductGroups, allImageIds, productName, setProductName } =
    useProductGroups(initialSelected?.productGroups, initialSelected?.productName);

  // Auto-select images from chat history when starting fresh (no prior selection)
  const didAutoSelect = useRef(false);
  useEffect(() => {
    if (didAutoSelect.current) return;
    if (initialSelected?.productGroups?.length) { didAutoSelect.current = true; return; }
    if (!chatImages.length || !displayImages.length) return;

    const getPath = (url) => url?.match(/\/assets\/([^?]+)/)?.[1] || null;
    const chatUrlSet = new Set(chatImages.map((i) => i.url));
    const chatPathSet = new Set(chatImages.map((i) => getPath(i.url)).filter(Boolean));

    const matched = displayImages.filter((img) => {
      if (chatUrlSet.has(img.url)) return true;
      const p = getPath(img.url);
      return p && chatPathSet.has(p);
    });
    if (!matched.length) return;
    didAutoSelect.current = true;

    matched.forEach((img) => {
      addImageToGroup(img.id, groups[0].id);
      setImageStatus((prev) => prev[img.id] ? prev : { ...prev, [img.id]: "ready" });
    });
    autoFillProductName(matched[0].name);
  }, [displayImages, chatImages]); // eslint-disable-line react-hooks/exhaustive-deps

  const imageMap = useMemo(() => {
    const map = new Map(displayImages.map((img) => [img.id, img]));
    droppedAssets.forEach((a) => { if (!map.has(a.id)) map.set(a.id, a); });
    return map;
  }, [displayImages, droppedAssets]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleImageStatusChange = useCallback((imageId, status) => {
    setImageStatus((prev) => ({ ...prev, [imageId]: status }));
  }, []);

  const handleRemoveImage = useCallback((imageId) => {
    removeImage(imageId);
  }, [removeImage]);

  const handleNativeDrop = useCallback((groupId, asset) => {
    if (!imageMap.has(asset.id)) {
      setDroppedAssets((prev) => [...prev, { id: asset.id, url: asset.url, name: asset.name || "Product" }]);
    }
    addImageToGroup(asset.id, groupId);
    autoFillProductName(asset.name);
    // Default new images to "ready"
    setImageStatus((prev) => prev[asset.id] ? prev : { ...prev, [asset.id]: "ready" });
  }, [imageMap, addImageToGroup, autoFillProductName]);

  const handleDragStart = ({ active }) => {
    setActiveImage(imageMap.get(active.id) || null);
  };

  const handleDragEnd = ({ active, over }) => {
    setActiveImage(null);
  };

  const handleContinue = () => {
    const selectedImages = [...allImageIds].map((id) => imageMap.get(id)).filter(Boolean);
    const productGroups = buildProductGroups(imageMap);
    // Filter imageStatus to only include active images
    const filteredStatus = {};
    for (const id of allImageIds) {
      if (imageStatus[id]) filteredStatus[id] = imageStatus[id];
    }
    onSelect({
      imageUrls: selectedImages.map((img) => img.url),
      selectedImages,
      productGroups,
      imageStatus: filteredStatus,
      productName: productName || "Product",
      label: `${selectedImages.length} image${selectedImages.length !== 1 ? "s" : ""} for ${productName || "Product"}`,
    });
  };

  const handleOuterDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled || !onUploadFile) return;
    if (e.dataTransfer.files.length > 0) {
      Array.from(e.dataTransfer.files).forEach((file) => onUploadFile(file));
    }
  };

  const handleOuterDragOver = (e) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) setDragOver(true);
  };

  if (!displayImages.length && !onUploadFile) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <PhotoIcon className="w-10 h-10 text-slate/30" />
        <p className="text-sm text-slate/60">No product images found. You can add them later.</p>
        <button type="button" onClick={onSkip} disabled={disabled} className="text-sm text-plum hover:text-plum/80 transition-colors">
          Skip for now
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col gap-3 ${dragOver ? "ring-2 ring-plum/30 rounded-lg" : ""}`}
      onDragOver={handleOuterDragOver}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleOuterDrop}
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <ProductOrganizer
          groups={groups}
          imageMap={imageMap}
          onRemoveImage={handleRemoveImage}
          onNativeDrop={handleNativeDrop}
          productName={productName}
          onProductNameChange={setProductName}
          imageStatus={imageStatus}
          onImageStatusChange={handleImageStatusChange}
        />

        <DragOverlay>
          {activeImage && (
            <div className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-paper border border-plum/30 shadow-md">
              <img src={activeImage.url} alt={activeImage.name} className="w-8 h-8 rounded object-cover" />
              <span className="text-[11px] text-ink/70">{activeImage.name || "Product"}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueLabel={`Continue with ${allImageIds.size} selected`}
        continueDisabled={allImageIds.size === 0}
        onSecondary={onSkip}
        secondaryLabel="Skip for now"
        disabled={disabled}
      />
    </div>
  );
}
