"use client";

import { useRef, useState, useCallback } from "react";
import { mutate } from "swr";

export function useLogoUpload() {
  const fileInputRef = useRef(null);
  const [isUploading, setIsUploading] = useState(false);

  const uploadLogo = useCallback(async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", "logo");

      const response = await fetch("/api/assets/upload", { method: "POST", body: formData });
      const data = await response.json();

      if (response.ok && data.asset) {
        mutate("assets", (prev) => [data.asset, ...(prev || [])], false);
        if (data.wasRenamed) {
          alert(`A file named "${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
        }
        return;
      }
      throw new Error(data.error || "Failed to upload logo");
    } catch (error) {
      alert(error.message || "Failed to upload logo");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, []);

  return { fileInputRef, isUploading, uploadLogo };
}
