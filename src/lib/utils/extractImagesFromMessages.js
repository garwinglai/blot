/**
 * Extract image URLs from chat message history.
 * Supports: markdown ![alt](url), user-attached format "image_N: url", and metadata.pending_action.payload.image_urls.
 * @param {Array<{ role: string, content: string, metadata?: object }>} messages
 * @returns {Array<{ id: string, url: string, name: string }>}
 */
export function extractImagesFromMessages(messages) {
  if (!messages?.length) return [];

  const seen = new Set();
  const result = [];

  for (const msg of messages) {
    const content = msg?.content || "";

    // Markdown images: ![alt](url)
    const markdownRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = markdownRegex.exec(content)) !== null) {
      const url = m[1].trim();
      if (url && !seen.has(url)) {
        seen.add(url);
        result.push({
          id: `hist-${url.slice(-12).replace(/\W/g, "")}-${result.length}`,
          url,
          name: "Image",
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
          name: "Attached",
        });
      }
    }

    // metadata.image_urls (user message attachments)
    const metaUrls = msg?.metadata?.image_urls;
    if (Array.isArray(metaUrls)) {
      for (const url of metaUrls) {
        const u = typeof url === "string" ? url.trim() : "";
        if (u && !seen.has(u)) {
          seen.add(u);
          result.push({
            id: `hist-user-${u.slice(-12).replace(/\W/g, "")}-${result.length}`,
            url: u,
            name: "Attached",
          });
        }
      }
    }

    // metadata.pending_action.payload.image_url or image_urls
    const payload = msg?.metadata?.pending_action?.payload;
    if (payload) {
      const urls = [].concat(
        payload.image_url ? [payload.image_url] : [],
        payload.image_urls || []
      );
      // image_request.assets (propose_image_request / approve_image_request flow)
      const irAssets = payload.image_request?.assets;
      if (Array.isArray(irAssets)) {
        for (const a of irAssets) {
          const u = typeof a?.url === "string" ? a.url.trim() : "";
          if (u && !seen.has(u)) urls.push(u);
        }
      }
      for (const url of urls) {
        const u = typeof url === "string" ? url.trim() : "";
        if (u && !seen.has(u)) {
          seen.add(u);
          result.push({
            id: `hist-meta-${u.slice(-12).replace(/\W/g, "")}-${result.length}`,
            url: u,
            name: "Image",
          });
        }
      }
    }
  }

  return result;
}
