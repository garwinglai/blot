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
    mimeType: asset.mime_type,
    rawSize: asset.file_size,
    rawDate: new Date(asset.created_at).getTime(),
    isLogo: asset.is_logo || false,
  };
}

/**
 * Filter assets by type and search query
 */
export function filterAssets(assets, { activeTab, searchQuery }) {
  let filtered = assets;

  if (activeTab !== "all") {
    filtered = filtered.filter((asset) => asset.type === activeTab);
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
