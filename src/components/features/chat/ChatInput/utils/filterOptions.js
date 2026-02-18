/**
 * Mention option utilities for @assets, /integrations, #aspect, ~layout
 */

import wireframesConfig from "@/data/adWireframes.json";
import { getLayoutDisplayName } from "@/lib/layout/resolveTemplate";

const MAX_VISIBLE = 2;

/** Aspect ratios — keys match API (blotCampaignTools, fal, etc.) */
export const ASPECT_OPTIONS = [
  { id: "square", label: "1:1", type: "aspect", insertText: "#1:1" },
  { id: "portrait_4x5", label: "4:5", type: "aspect", insertText: "#4:5" },
  { id: "story", label: "9:16", type: "aspect", insertText: "#9:16" },
  { id: "landscape", label: "16:9", type: "aspect", insertText: "#16:9" },
];

/** Layout templates from adWireframes — for layout selector modal */
export function getLayoutOptions() {
  const templates = wireframesConfig?.templates || [];
  return templates.map((t) => ({
    id: t.id,
    label: getLayoutDisplayName(t),
    type: "layout",
    insertText: `~${t.id}`,
    aspectRatio: t.aspectRatio,
    layoutType: t.layoutType,
    slots: t.slots || [],
  }));
}

/**
 * Get all options for a trigger type (used by modal)
 */
export function getAllOptions(type, data) {
  switch (type) {
    case 'aspect':
      return ASPECT_OPTIONS;

    case 'layout':
      return getLayoutOptions();

    case 'asset':
      return (data.assets || []).map(a => ({
        id: a.id,
        label: a.name || a.file_name,
        type: 'asset',
        meta: a.file_type || 'file',
        url: a.url || null,
        isImage: a.type === 'image' || a.file_type === 'image',
      }));

    case 'integration': {
      // Deduplicate by platform — show one entry per platform
      const seen = new Set();
      return (data.integrations || [])
        .filter(i => i.is_active)
        .filter(i => {
          if (seen.has(i.platform)) return false;
          seen.add(i.platform);
          return true;
        })
        .map(i => ({
          id: i.id || i.platform,
          label: i.platform.charAt(0).toUpperCase() + i.platform.slice(1),
          type: 'integration',
          meta: i.platform_username || 'Connected',
        }));
    }

    default:
      return [];
  }
}

/**
 * Filter and return matching options for dropdown
 * Max 2 visible with "see more" (aspect shows all 4)
 */
export function filterOptions(type, query, data) {
  const all = getAllOptions(type, data);
  const filtered = all.filter(o => o.label.toLowerCase().includes(query.toLowerCase()));

  // layout: always open modal (no inline dropdown)
  // aspect: show all 4 inline
  const showAllInline = type === 'aspect';
  const optionsForDropdown = type === 'layout' ? [] : showAllInline ? filtered : filtered.slice(0, MAX_VISIBLE);
  const hasMore = type === 'layout' ? true : !showAllInline && filtered.length > MAX_VISIBLE;

  return {
    options: optionsForDropdown,
    hasMore,
  };
}
