/**
 * Extract storage path from Supabase URL for matching (handles signed URLs).
 * @param {string} url
 * @returns {string|null}
 */
function getStoragePathFromUrl(url) {
  if (!url || typeof url !== "string") return null;
  const m = url.match(/\/assets\/([^?]+)/);
  return m ? m[1] : null;
}

/**
 * Resolve image name from assets (exact URL or storage path match).
 * @param {string} imageUrl
 * @param {Array<{ id: string, url?: string, name?: string, file_name?: string, storage_path?: string }>} assets
 * @returns {string|null}
 */
function resolveNameFromAssets(imageUrl, assets) {
  if (!assets?.length || !imageUrl) return null;
  for (const a of assets) {
    if (a.url === imageUrl) return a.name ?? a.file_name ?? null;
    const imgPath = getStoragePathFromUrl(imageUrl);
    const assetPath = a.storage_path ?? getStoragePathFromUrl(a.url);
    if (imgPath && assetPath && imgPath === assetPath) return a.name ?? a.file_name ?? null;
  }
  return null;
}

/**
 * Extract image URLs from chat message history.
 * Supports: markdown ![alt](url), user-attached format "image_N: url", and metadata.pending_action.payload.image_urls.
 * @param {Array<{ role: string, content: string, metadata?: object }>} messages
 * @param {Array<{ id: string, url?: string, name?: string, file_name?: string, storage_path?: string }>} [assets]
 * @returns {Array<{ id: string, url: string, name: string }>}
 */
export function extractImagesFromMessages(messages, assets) {
  if (!messages?.length) return [];

  const seen = new Set();
  const result = [];
  const resolveName = (url, fallback) =>
    resolveNameFromAssets(url, assets) ?? fallback;

  for (const msg of messages) {
    const content = msg?.content || "";

    // Markdown images: ![alt](url) - use alt text when present
    const markdownRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
    let m;
    while ((m = markdownRegex.exec(content)) !== null) {
      const alt = m[1]?.trim();
      const url = m[2].trim();
      if (url && !seen.has(url)) {
        seen.add(url);
        result.push({
          id: `hist-${url.slice(-12).replace(/\W/g, "")}-${result.length}`,
          url,
          name: resolveName(url, alt || "Image"),
        });
      }
    }

    // User attached: "image_1: url, image_2: url"
    const userAttachedRegex = /image_\d+:\s*([^\s,]+)/g;
    while ((m = userAttachedRegex.exec(content)) !== null) {
      const url = m[1].trim();
      if (url && !seen.has(url)) {
        seen.add(url);
        result.push({
          id: `hist-att-${url.slice(-12).replace(/\W/g, "")}-${result.length}`,
          url,
          name: resolveName(url, "Attached"),
        });
      }
    }

    // metadata.image_urls (user message attachments)
    const metaUrls = msg?.metadata?.image_urls;
    const mentionIds = msg?.metadata?.mentions?.assets;
    const hasMentionedAssets = Array.isArray(mentionIds) && mentionIds.length > 0;
    const assetById = Object.fromEntries((assets || []).map((a) => [a.id, a]));
    if (Array.isArray(metaUrls)) {
      for (let i = 0; i < metaUrls.length; i++) {
        const u = typeof metaUrls[i] === "string" ? metaUrls[i].trim() : "";
        if (u && !seen.has(u)) {
          seen.add(u);
          const asset = hasMentionedAssets && mentionIds[i] ? assetById[mentionIds[i]] : null;
          const name = asset ? (asset.name ?? asset.file_name) : resolveName(u, "Attached");
          result.push({
            id: `hist-user-${u.slice(-12).replace(/\W/g, "")}-${result.length}`,
            url: u,
            name: name || "Attached",
          });
        }
      }
    }

    // metadata.pending_action.payload.image_url or image_urls + image_request.assets
    const payload = msg?.metadata?.pending_action?.payload;
    if (payload) {
      const irAssets = payload.image_request?.assets;
      const urlToName = new Map();
      if (Array.isArray(irAssets)) {
        for (const a of irAssets) {
          const u = typeof a?.url === "string" ? a.url.trim() : "";
          if (u && (a.name || a.file_name)) urlToName.set(u, a.name || a.file_name);
        }
      }
      const allUrls = [].concat(
        payload.image_url ? [payload.image_url] : [],
        payload.image_urls || [],
        ...(Array.isArray(irAssets) ? irAssets.map((a) => a?.url).filter(Boolean) : [])
      );
      for (const item of allUrls) {
        const u = typeof item === "string" ? item.trim() : (item?.url ? String(item.url).trim() : "");
        if (u && !seen.has(u)) {
          seen.add(u);
          const name = urlToName.get(u) ?? resolveName(u, "Image");
          result.push({
            id: `hist-meta-${u.slice(-12).replace(/\W/g, "")}-${result.length}`,
            url: u,
            name: name || "Image",
          });
        }
      }
    }
  }

  return result;
}

/**
 * Single source of truth for conversation workspace images.
 * Returns stored workspace_images when present and non-empty; otherwise extracts from messages.
 * When assets are provided, resolved names from the asset library for accurate display.
 * @param {object} conversation - Conversation object with metadata.workspace_images
 * @param {Array} messages - Chat messages (for fallback extraction)
 * @param {Array<{ id: string, url?: string, name?: string, file_name?: string, storage_path?: string }>} [assets]
 * @returns {Array<{ id: string, url: string, name: string, source?: string }>}
 */
export function getConversationImages(conversation, messages, assets) {
  const stored = conversation?.metadata?.workspace_images;
  if (Array.isArray(stored) && stored.length > 0) {
    return stored.map((img) => ({ ...img, source: img.source || "user" }));
  }
  return extractImagesFromMessages(messages || [], assets);
}
