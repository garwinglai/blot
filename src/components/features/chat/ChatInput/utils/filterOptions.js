/**
 * Mention option utilities for @products and #assets
 */

const MAX_VISIBLE = 6;

/**
 * Get all options for a trigger type (used by modal)
 */
export function getAllOptions(type, data) {
  switch (type) {
    case 'product': {
      // `dbId` is the row UUID; `id` on this shape is the SHOPIFY id. Only the UUID grounds a mention.
      return (data.products || []).filter(p => p.dbId).map(p => ({
        id: p.dbId,
        label: p.title,
        type: 'product',
        url: p.images?.[0]?.url || null,
        images: p.images || [],
        _source: 'product',
      }));
    }

    case 'asset': {
      return (data.assets || []).map(a => ({
        id: a.id,
        label: a.name || a.file_name,
        type: 'asset',
        meta: a.file_type || 'file',
        url: a.url || null,
        isImage: a.type === 'image' || a.file_type === 'image',
        isVideo: a.type === 'video' || a.file_type === 'video',
        _source: 'brand',
      }));
    }

    default:
      return [];
  }
}

/**
 * Filter and return matching options for dropdown
 * Max 6 visible with "see more" for products and assets
 */
export function filterOptions(type, query, data) {
  const all = getAllOptions(type, data);
  const filtered = all.filter(o => o.label.toLowerCase().includes(query.toLowerCase()));

  const optionsForDropdown = filtered.slice(0, MAX_VISIBLE);
  const hasMore = filtered.length > MAX_VISIBLE;

  return {
    options: optionsForDropdown,
    hasMore,
  };
}
