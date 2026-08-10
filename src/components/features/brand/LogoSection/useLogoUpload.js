"use client";

import { useRef, useState, useCallback } from "react";
import { mutate } from "swr";

export function useLogoUpload() {
  const fileInputRef = useRef(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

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
        // The API demotes any previous logo to is_logo:false — mirror that in the
        // cache so the section shows exactly one logo without a refetch.
        mutate(
          "assets",
          (prev) => [data.asset, ...(prev || []).map((a) => (a.is_logo ? { ...a, is_logo: false } : a))],
          false
        );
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

  const deleteLogo = useCallback(async (assetId) => {
    if (!assetId) return;
    try {
      setIsDeleting(true);
      mutate("assets", (prev) => (prev || []).filter((a) => a.id !== assetId), false);
      const response = await fetch(`/api/assets?id=${assetId}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        mutate("assets");
        throw new Error(data.error || "Failed to delete logo");
      }
    } catch (error) {
      alert(error.message || "Failed to delete logo");
    } finally {
      setIsDeleting(false);
    }
  }, []);

  return { fileInputRef, isUploading, isDeleting, uploadLogo, deleteLogo };
}
