"use client";

import { useState, useEffect, useRef } from "react";
import { mutate } from "swr";
import { CheckIcon } from "@heroicons/react/24/solid";

const setsEqual = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export default function SelectScrapedImagesStep({ classifiedImages, brandImportStatus, onContinue, onBack, direction, initialSelected, onSelectionChange }) {
  const [selected, setSelected] = useState(() => initialSelected ? new Set(initialSelected) : new Set());
  const [submitting, setSubmitting] = useState(false);
  const didAutoSkip = useRef(false);
  const initialSetRef = useRef(initialSelected ? new Set(initialSelected) : new Set());

  const images = classifiedImages || [];
  const loading = brandImportStatus !== "done" && brandImportStatus !== "error";
  const isEmpty = !loading && images.length === 0;

  // Auto-skip if no images available (after import finishes)
  useEffect(() => {
    if (isEmpty && !didAutoSkip.current) {
      didAutoSkip.current = true;
      if (direction === "backward") {
        onBack();
      } else {
        onContinue();
      }
    }
  }, [isEmpty, onContinue, onBack, direction]);

  const toggle = (url) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selected.size === images.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(images.map((img) => img.url)));
    }
  };

  const handleContinue = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const changed = !setsEqual(selected, initialSetRef.current);
      onSelectionChange?.([...selected]);

      if (changed) {
        const selectedImages = images.filter((img) => selected.has(img.url));
        const deselectedUrls = [...initialSetRef.current].filter((url) => !selected.has(url));

        const payload = selectedImages.map((img) => ({
          imageUrl: img.url,
          fileName: img.fileName || "Website_Image",
          category: img.category || "product",
          description: img.description || null,
          sourceUrl: img.url,
        }));

        await fetch("/api/assets/save-selected", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            images: payload,
            ...(deselectedUrls.length > 0 && { removeSourceUrls: deselectedUrls }),
          }),
        });

        initialSetRef.current = new Set(selected);
        mutate("assets");
      }

      await onContinue();
    } catch {
      setSubmitting(false);
    }
  };

  if (isEmpty) return null;

  const allSelected = selected.size === images.length && images.length > 0;

  return (
    <div>
      <button onClick={onBack} disabled={submitting} className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
        &larr; Back
      </button>
      <div className="text-center mb-6">
        <h1 className="text-2xl font-semibold text-ink mb-2">Images from your website</h1>
        <p className="text-slate text-sm">
          {loading
            ? "Analyzing your website for images..."
            : `We found ${images.length} image${images.length !== 1 ? "s" : ""}. Select which to import.`}
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-slate py-12">
          <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span>Scanning website images...</span>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs text-slate">{selected.size} of {images.length} selected</span>
            <button onClick={handleSelectAll} className="text-xs text-plum hover:text-plum/80 font-medium transition-colors">
              {allSelected ? "Deselect all" : "Select all"}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[50vh] overflow-y-auto pb-4">
            {images.map((img) => (
              <ImageCard key={img.url} image={img} selected={selected.has(img.url)} onToggle={toggle} />
            ))}
          </div>
          <button
            onClick={handleContinue}
            disabled={submitting}
            className="w-full mt-4 px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {submitting ? "Importing..." : selected.size > 0 ? `Import ${selected.size} image${selected.size !== 1 ? "s" : ""}` : "Skip"}
          </button>
        </>
      )}
    </div>
  );
}

function ImageCard({ image, selected, onToggle }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(image.url)}
      className={`relative rounded-lg border-2 overflow-hidden transition-all text-left hover:border-plum/50 ${
        selected ? "border-plum ring-2 ring-plum/30" : "border-silver/40"
      }`}
    >
      <div className="aspect-square bg-silver/10">
        <img src={image.url} alt={image.description || ""} className="w-full h-full object-cover" loading="lazy" />
      </div>
      <div className="p-2">
        <p className="text-[11px] text-slate truncate capitalize">{image.category}</p>
      </div>
      {selected && (
        <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-plum flex items-center justify-center">
          <CheckIcon className="w-4 h-4 text-paper" />
        </span>
      )}
    </button>
  );
}
