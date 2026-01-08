"use client";

import { useState } from "react";
import { GradientTile } from "@/components/ui";
import { UploadZone } from "./UploadZone";

export function AssetsUploadArea({ onFileChange, fileInputRef, isUploading }) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isUploading) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (isUploading) return;

    const file = e.dataTransfer.files?.[0];
    if (file) {
      // Create a synthetic event to reuse the existing handler
      const syntheticEvent = { target: { files: [file] } };
      onFileChange(syntheticEvent);
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <GradientTile
        opacity={isDragging ? 100 : 60}
        hoverEffect
        inline
        className={`px-4 py-3 transition-all ${isDragging ? "ring-2 ring-plum/50" : ""}`}
      >
        <div className="flex items-center gap-6">
          <div>
            <p className="text-sm font-medium text-ink">
              {isDragging ? "Drop to upload" : "Drop files here or click to upload"}
            </p>
            <p className="text-xs text-slate mt-0.5">
              Images and documents up to 10MB
            </p>
          </div>
          <UploadZone
            onFileChange={onFileChange}
            fileInputRef={fileInputRef}
            isUploading={isUploading}
          />
        </div>
      </GradientTile>
    </div>
  );
}
