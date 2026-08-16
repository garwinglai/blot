/**
 * Asset transformation utilities
 */

import { formatFileSize } from "./formatting";
import { formatDate } from "@/lib/utils";

/**
 * Transform a raw asset from the API to display format
 */
export function transformAssetForDisplay(asset) {
  return {
    id: asset.id,
    name: asset.file_name,
    type: asset.file_type,
    size: formatFileSize(asset.file_size),
    date: formatDate(asset.created_at),
    url: asset.url,
    thumbUrl: asset.thumb_url || asset.url,
    mimeType: asset.mime_type,
    rawSize: asset.file_size,
    rawDate: new Date(asset.created_at).getTime(),
    isLogo: asset.is_logo || false,
    assetCategory: asset.asset_category || null,
    description: asset.description || null,
    // What this image was generated from (null for uploads) + the asset it was
    // edited from, so a preview can explain the image and link back.
    generationPrompt: asset.generation_prompt || null,
    generationSourceAssetId: asset.generation_source_asset_id || null,
    storage_path: asset.storage_path ?? null,
    file_name: asset.file_name,
  };
}

/**
 * Filter assets by type, category, and search query
 */
export function filterAssets(assets, { activeTab, searchQuery, category }) {
  let filtered = assets;

  if (activeTab !== "all") {
    filtered = filtered.filter((asset) => asset.type === activeTab);
  }

  // Filter by category
  if (category && category !== "all") {
    if (category === "video") {
      filtered = filtered.filter((asset) => asset.mimeType?.startsWith("video/"));
    } else if (category === "image") {
      filtered = filtered.filter((asset) => asset.mimeType?.startsWith("image/"));
    } else if (category === "logo") {
      filtered = filtered.filter((asset) => asset.isLogo || asset.assetCategory === "logo");
    } else if (category === "product") {
      filtered = filtered.filter((asset) => asset.assetCategory === "product");
    } else if (category === "lifestyle") {
      filtered = filtered.filter((asset) => asset.assetCategory === "lifestyle");
    } else if (category === "people") {
      filtered = filtered.filter((asset) => asset.assetCategory === "people");
    } else if (category === "general") {
      // General includes: explicitly "general", null/undefined, or any legacy categories.
      // ⚠️ Every NAMED category has to be listed in the exclusion below, or it lands
      // in General as well as its own tab and the two filters disagree. "people" was
      // added 2026-08-15; the next one needs adding here too.
      filtered = filtered.filter((asset) =>
        asset.assetCategory === "general" ||
        !asset.assetCategory ||
        (asset.assetCategory !== "logo" && asset.assetCategory !== "product"
          && asset.assetCategory !== "lifestyle" && asset.assetCategory !== "people")
      );
    }
  }

  if (searchQuery.trim()) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter((asset) =>
      asset.name.toLowerCase().includes(query)
    );
  }

  return filtered;
}

/**
 * Sort assets by various criteria
 */
export function sortAssets(assets, sortBy) {
  const sorted = [...assets];

  switch (sortBy) {
    case "newest":
      sorted.sort((a, b) => b.rawDate - a.rawDate);
      break;
    case "oldest":
      sorted.sort((a, b) => a.rawDate - b.rawDate);
      break;
    case "name-asc":
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case "name-desc":
      sorted.sort((a, b) => b.name.localeCompare(a.name));
      break;
    case "size-desc":
      sorted.sort((a, b) => b.rawSize - a.rawSize);
      break;
    case "size-asc":
      sorted.sort((a, b) => a.rawSize - b.rawSize);
      break;
    default:
      break;
  }

  return sorted;
}
