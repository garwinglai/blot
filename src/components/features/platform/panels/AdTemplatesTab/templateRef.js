import { templateImageUrl } from "@/content/adTemplates";

/**
 * Encode a template as a chat-input reference, in the same payload shape
 * ResearchPanel/media.js builds for a competitor ad. Both land in useChatInput's
 * adToCopy effect.
 *
 * ⚠️ `source: "template"` is read in two places. useChatInputDrop uses it to store
 * the bytes as multipart instead of the Meta-only JSON url path, and useChatInput
 * uses it to word the prompt. Without it the payload is treated as a competitor
 * ad, the store 403s and the ask is wrong.
 *
 * Template files are public and permanent under /ad-templates, so one
 * same-origin path serves as fetch url, preview and source, with no mediaProxy.
 */
export function templateRefPayload(template) {
  const url = templateImageUrl(template.id);
  return {
    source: "template",
    // Prefixed because attachResearchReference builds the row id as `ref:${id}`
    // and dedupes on it, so a template id must not collide with a research ad id.
    id: `tpl:${template.id}`,
    sourceUrl: url,
    fetchUrl: url,
    // The grid already drew this file, so the thumbnail paints from cache.
    previewUrl: url,
    // Shown as the #token. attachResearchReference sanitises it and suffixes on
    // collision, which matters because one shot name repeats across industries.
    name: template.shot,
  };
}
