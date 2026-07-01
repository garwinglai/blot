import { useState, useCallback } from "react";

const ACCEPTED = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".pdf", ".mp4", ".mov", ".webm"];

function isAccepted(file) {
  const ext = "." + (file.name?.split(".").pop() ?? "").toLowerCase();
  return ACCEPTED.includes(ext);
}

export default function useAssetDrop({ isUploading, onFileChange }) {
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

      const files = Array.from(e.dataTransfer.files || []);
      const accepted = files.filter(isAccepted);
      if (accepted.length > 0) onFileChange({ target: { files: accepted } });
    },
    [isUploading, onFileChange]
  );

  return { isDragging, handleDragOver, handleDragLeave, handleDrop };
}
