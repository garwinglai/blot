/**
 * Mention option utilities for @products, #assets, /integrations
 */

const MAX_VISIBLE = 2;

/**
 * Get all options for a trigger type (used by modal)
 */
export function getAllOptions(type, data) {
  switch (type) {
    case 'product': {
      return (data.products || []).map(p => ({
        id: p.dbId || p.id,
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
        _source: 'brand',
      }));
    }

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
 * Max 2 visible with "see more" for products and assets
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
