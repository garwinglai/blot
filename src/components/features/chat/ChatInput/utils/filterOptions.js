/**
 * Mention option utilities for @assets, #brand, /integrations
 */

const MAX_VISIBLE = 2;

// Static brand options
const BRAND_OPTIONS = [
  { id: 'colors', label: 'Colors', type: 'brand', meta: 'Brand colors palette' },
  { id: 'voice', label: 'Voice', type: 'brand', meta: 'Brand voice & tone' },
  { id: 'typography', label: 'Typography', type: 'brand', meta: 'Font styles' },
];

/**
 * Get all options for a trigger type (used by modal)
 */
export function getAllOptions(type, data) {
  switch (type) {
    case 'asset':
      return (data.assets || []).map(a => ({
        id: a.id,
        label: a.name || a.file_name,
        type: 'asset',
        meta: a.file_type || 'file',
      }));

    case 'brand':
      return BRAND_OPTIONS;

    case 'integration':
      return (data.integrations || [])
        .filter(i => i.is_active)
        .map(i => ({
          id: i.platform,
          label: i.platform.charAt(0).toUpperCase() + i.platform.slice(1),
          type: 'integration',
          meta: i.platform_username || 'Connected',
        }));

    default:
      return [];
  }
}

/**
 * Filter and return matching options for dropdown
 * - Brand: shows all 3 options (no "see more")
 * - Assets/Integrations: max 2 visible with "see more"
 */
export function filterOptions(type, query, data) {
  const all = getAllOptions(type, data);
  const filtered = all.filter(o => o.label.toLowerCase().includes(query.toLowerCase()));

  // Brand shows all options (only 3), others limited to MAX_VISIBLE
  if (type === 'brand') {
    return {
      options: filtered,
      hasMore: false,
    };
  }

  return {
    options: filtered.slice(0, MAX_VISIBLE),
    hasMore: filtered.length > MAX_VISIBLE,
  };
}
