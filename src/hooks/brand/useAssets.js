"use client";

import { useState, useMemo, useRef, useCallback } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { transformAssetForDisplay, filterAssets, sortAssets } from "@/lib/utils/assetTransforms";
import { createClient } from "@/services/database/client";

export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime", "video/webm"];
export const VIDEO_EXTENSIONS = ["mp4", "mov", "webm"];
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB

/**
 * Is this dropped/picked File a video? Extension is the fallback because some
 * browsers hand back an empty `file.type` for .mov, which would otherwise route
 * a video into the image upload path and fail on the wrong bucket.
 */
export function isVideoFile(file) {
  if (!file) return false;
  if (VIDEO_MIME_TYPES.includes(file.type)) return true;
  if ((file.type || "").startsWith("video/")) return true;
  const ext = (file.name?.split(".").pop() ?? "").toLowerCase();
  return VIDEO_EXTENSIONS.includes(ext);
}

/** The SWR key for the asset library. One string, so anything can revalidate it. */
export const ASSETS_KEY = "assets";

const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

/**
 * Refetch the asset library from anywhere, for callers that change it through a
 * route this hook knows nothing about.
 *
 * ⚠️ Needed because the library is cached with `revalidateOnFocus: false` and a
 * 60s `dedupingInterval` — so a row written server-side (saving a competitor ad
 * mirrors one in) was invisible until the interval lapsed or the page reloaded.
 * Opening the Assets panel right after saving showed a stale list, which read as
 * the save having failed.
 */
export function revalidateAssets() {
  return globalMutate(ASSETS_KEY);
}

export function useAssets() {
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [category, setCategory] = useState("all");
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef(null);

  const { data: assets = [], error, isLoading, mutate } = useSWR(ASSETS_KEY, fetchAssets, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000,
  });

  // Transform and filter assets
  const filteredAssets = useMemo(() => {
    const transformed = assets.map(transformAssetForDisplay);
    const filtered = filterAssets(transformed, { activeTab, searchQuery, category });
    return sortAssets(filtered, sortBy);
  }, [assets, activeTab, searchQuery, sortBy, category]);

  const uploadFile = useCallback(async (file) => {
    if (!file) return null;
    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/assets/upload", { method: "POST", body: formData });
      const data = await response.json();

      if (response.ok && data.asset) {
        mutate((prev) => [data.asset, ...(prev || [])], false);
        if (data.wasRenamed) {
          alert(`A file named "${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
        }
        return data.asset;
      }
      throw new Error(data.error || "Failed to upload file");
    } catch (error) {
      console.error("Upload error:", error);
      throw error;
    } finally {
      setIsUploading(false);
    }
  }, [mutate]);

  // Videos upload straight to Supabase storage via a signed upload URL so the
  // bytes never hit the Vercel API body limit. Flow: mint URL -> direct upload
  // -> finalize (records the asset row + returns a signed read URL).
  const uploadVideo = useCallback(async (file) => {
    if (!file) return null;
    if (file.size > MAX_VIDEO_SIZE) {
      throw new Error("Video exceeds 100MB limit");
    }
    const ext = (file.name?.split(".").pop() ?? "").toLowerCase();
    const extMime = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" }[ext];
    const mimeType = VIDEO_MIME_TYPES.includes(file.type) ? file.type : extMime || "video/mp4";

    try {
      setIsUploading(true);

      const urlRes = await fetch("/api/assets/video-upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, fileType: mimeType, fileSize: file.size }),
      });
      const urlData = await urlRes.json();
      if (!urlRes.ok) throw new Error(urlData.error || "Failed to prepare upload");

      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from("videos")
        .uploadToSignedUrl(urlData.path, urlData.token, file, { contentType: mimeType });
      if (uploadError) throw new Error(uploadError.message || "Upload failed");

      const finalizeRes = await fetch("/api/assets/video-finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storage_path: urlData.path,
          file_name: urlData.fileName,
          file_size: file.size,
          mime_type: mimeType,
        }),
      });
      const finalizeData = await finalizeRes.json();
      if (!finalizeRes.ok || !finalizeData.asset) {
        throw new Error(finalizeData.error || "Failed to save video");
      }

      mutate((prev) => [finalizeData.asset, ...(prev || [])], false);
      if (urlData.wasRenamed) {
        alert(`A file named "${urlData.originalName}" already exists. Saved as "${urlData.fileName}" instead.`);
      }
      return finalizeData.asset;
    } catch (error) {
      console.error("Video upload error:", error);
      throw error;
    } finally {
      setIsUploading(false);
    }
  }, [mutate]);

  const handleFileChange = useCallback(
    async (event) => {
      const files = Array.from(event.target.files || []);
      if (files.length === 0) return;
      for (const file of files) {
        try {
          if (isVideoFile(file)) {
            await uploadVideo(file);
          } else {
            await uploadFile(file);
          }
        } catch (error) {
          console.error("Upload error:", error.message);
        }
      }
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [uploadFile, uploadVideo]
  );

  const handleRename = useCallback(async (assetId, newName) => {
    const response = await fetch("/api/assets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: assetId, file_name: newName }),
    });
    const data = await response.json();

    if (response.ok && data.asset) {
      mutate((prev) => prev?.map((a) => (a.id === assetId ? { ...a, file_name: data.asset.file_name } : a)), false);
      if (data.wasRenamed) alert(`"${data.originalName}" already exists. Saved as "${data.asset.file_name}" instead.`);
      return data.asset.file_name;
    }
    throw new Error(data.error || "Failed to rename asset");
  }, [mutate]);

  const handleDelete = useCallback(async (assetId) => {
    mutate((prev) => prev?.filter((a) => a.id !== assetId), false);
    const response = await fetch(`/api/assets?id=${assetId}`, { method: "DELETE" });
    if (!response.ok) {
      mutate();
      const data = await response.json();
      throw new Error(data.error || "Failed to delete asset");
    }
    globalMutate("shopify-products");
  }, [mutate]);

  const handleOpen = useCallback((asset) => {
    if (asset.url) window.open(asset.url, "_blank");
  }, []);

  /**
   * Persist an AI-generated image from a chat_messages envelope into the
   * asset library. Returns the new asset row on success. The endpoint also
   * updates chat_messages.metadata.generated_images[entry].saved_to_asset_id
   * so subsequent renders show the "Saved" indicator without a refetch
   * round-trip needed (caller can also invalidate the chat hook for
   * belt-and-suspenders consistency).
   *
   * @param {Object} args
   * @param {string} args.message_id - chat_messages.id
   * @param {string} args.entry_id - generated_images[].id
   * @param {string} args.url - source image URL
   * @param {string} args.derivation_type - one of DERIVATION_TYPES
   * @param {string} [args.source_asset_id]
   * @param {string} [args.file_name]
   * @param {string} [args.asset_category]
   * @param {boolean} [args.replace_saved] - these are NEW pixels for an entry
   *   that may already be saved (the Canvas "Update creative" commit). Without
   *   it the route returns the previously saved asset and the edit never
   *   reaches the library.
   */
  const saveGeneratedImage = useCallback(async ({
    message_id,
    entry_id,
    url,
    derivation_type,
    source_asset_id = null,
    file_name = null,
    asset_category = null,
    width = null,
    height = null,
    replace_saved = false,
  }) => {
    const res = await fetch("/api/assets/save-generated", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message_id,
        entry_id,
        url,
        derivation_type,
        source_asset_id,
        file_name,
        asset_category,
        width,
        height,
        replace_saved,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Save failed (${res.status})`);
    }
    // Optimistic insert into the assets cache so the library shows the new
    // asset immediately. SWR revalidates on next focus.
    if (data.asset) {
      mutate((prev) => [data.asset, ...(prev || [])], false);
    }
    return data.asset;
  }, [mutate]);

  /**
   * Promote an AI-generated reel clip (generated_videos envelope entry) into the
   * asset library. Mirrors saveGeneratedImage; hits /api/assets/save-generated-video,
   * which copies the clip into the videos bucket, inserts a video assets row, and
   * marks the chat envelope's saved_to_asset_id.
   */
  const saveGeneratedVideo = useCallback(async ({ message_id, entry_id, url, source_asset_id = null, file_name = null }) => {
    const res = await fetch("/api/assets/save-generated-video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message_id, entry_id, url, source_asset_id, file_name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Save failed (${res.status})`);
    }
    if (data.asset) {
      mutate((prev) => [data.asset, ...(prev || [])], false);
    }
    return data.asset;
  }, [mutate]);

  /**
   * Replace the image of a chat generated-image envelope entry with an edited
   * version from the Canvas (a data URL). Swaps entry.url in place — same entry,
   * same creative_context, new pixels. Used by the canvas "Update creative"
   * button. Does NOT touch the asset library, so callers don't mutate the assets
   * cache; the chat surface refreshes via the blot:generation-complete event.
   */
  const updateGeneratedImageUrl = useCallback(async ({ message_id, entry_id, image_data_url, edit_prompt = null }) => {
    const res = await fetch("/api/assets/update-generated", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message_id, entry_id, image_data_url, edit_prompt }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Update failed (${res.status})`);
    }
    return data;
  }, []);

  const handleCategoryChange = useCallback(async (assetId, newCategory) => {
    // Optimistic update
    mutate((prev) => prev?.map((a) => (a.id === assetId ? { ...a, asset_category: newCategory, is_logo: newCategory === "logo" } : a)), false);

    const response = await fetch("/api/assets/category", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: assetId, asset_category: newCategory }),
    });

    if (!response.ok) {
      // Rollback on error
      mutate();
      const data = await response.json();
      throw new Error(data.error || "Failed to update category");
    }
  }, [mutate]);

  return {
    activeTab, setActiveTab,
    searchQuery, setSearchQuery,
    sortBy, setSortBy,
    category, setCategory,
    assets: filteredAssets,
    rawAssets: assets,
    isLoading, isUploading, error,
    handleFileChange, uploadFile, uploadVideo, handleRename, handleDelete, handleOpen, handleCategoryChange,
    saveGeneratedImage, saveGeneratedVideo, updateGeneratedImageUrl,
    refetch: mutate,
    fileInputRef,
  };
}
