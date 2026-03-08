import { useState, useCallback } from "react";

const ACCEPTED = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".pdf"];

function isAccepted(file) {
  const ext = "." + (file.name?.split(".").pop() ?? "").toLowerCase();
  return ACCEPTED.includes(ext);
}

export default function useAssetDrop({ isUploading, onFileChange, onWorkspaceImageDrop }) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isUploading) setIsDragging(true);
    },
    [isUploading]
  );

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      if (isUploading) return;

      // Check for workspace image drop first
      if (e.dataTransfer.types?.includes("application/json")) {
        try {
          const data = JSON.parse(e.dataTransfer.getData("application/json"));
          if (data.source === "workspace" && data.url) {
            onWorkspaceImageDrop?.(data);
            return;
          }
        } catch {}
      }

      // Fall back to file drop
      const file = e.dataTransfer.files?.[0];
      if (file && isAccepted(file)) onFileChange({ target: { files: [file] } });
    },
    [isUploading, onFileChange, onWorkspaceImageDrop]
  );

  return { isDragging, handleDragOver, handleDragLeave, handleDrop };
}
