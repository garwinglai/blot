/**
 * Filter options based on trigger type and query
 */

const MAX_VISIBLE = 2;

/**
 * Filter and return matching options
 * @param {string} type - 'asset', 'brand', or 'integration'
 * @param {string} query - Search query
 * @param {Object} data - { assets, brandKit, integrations }
 * @returns {{ options: Array<{ id: string, label: string, type: string }>, hasMore: boolean }}
 */
export function filterOptions(type, query, data) {
  switch (type) {
    case 'asset': {
      const filtered = (data.assets || [])
        .filter(a => (a.name || a.file_name)?.toLowerCase().includes(query))
        .map(a => ({ id: a.id, label: a.name || a.file_name, type: 'asset' }));
      return {
        options: filtered.slice(0, MAX_VISIBLE),
        hasMore: filtered.length > MAX_VISIBLE,
      };
    }

    case 'brand': {
      const brandOptions = [
        { id: 'colors', label: 'Colors', type: 'brand' },
        { id: 'voice', label: 'Voice', type: 'brand' },
        { id: 'typography', label: 'Typography', type: 'brand' },
      ];
      const filtered = brandOptions.filter(o => o.label.toLowerCase().includes(query));
      return {
        options: filtered.slice(0, MAX_VISIBLE),
        hasMore: filtered.length > MAX_VISIBLE,
      };
    }

    case 'integration': {
      const filtered = (data.integrations || [])
        .filter(i => i.is_active && i.platform?.toLowerCase().includes(query))
        .map(i => ({
          id: i.platform,
          label: i.platform.charAt(0).toUpperCase() + i.platform.slice(1),
          type: 'integration',
        }));
      return {
        options: filtered.slice(0, MAX_VISIBLE),
        hasMore: filtered.length > MAX_VISIBLE,
      };
    }

    default:
      return { options: [], hasMore: false };
  }
}
