import { useState, useCallback } from "react";

const ACCEPTED = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".pdf"];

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
      if (!isUploading && e.dataTransfer.types?.includes("Files")) setIsDragging(true);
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
      const file = e.dataTransfer.files?.[0];
      if (file && isAccepted(file)) onFileChange({ target: { files: [file] } });
    },
    [isUploading, onFileChange]
  );

  return { isDragging, handleDragOver, handleDragLeave, handleDrop };
}
