import { templateImageUrl } from "@/content/adTemplates";

/**
 * Encode a template as a chat-input reference — the same payload shape
 * ResearchPanel/media.js builds for a competitor ad, so both land in the one
 * consumer (useChatInput's adToCopy effect) and the composer reads identical
 * fields from either.
 *
 * ⚠️ `source: "template"` IS LOAD-BEARING IN TWO PLACES, and neither is cosmetic.
 * useChatInputDrop reads it to choose how the bytes are stored (multipart, not
 * the Meta-only JSON url path — see the note there), and useChatInput reads it to
 * pick the wording of the prompt. A payload that forgets it is silently treated
 * as a competitor ad: the store 403s and the composer writes the wrong ask.
 *
 * ⚠️ NO CDN, NO SIGNED URL, NO EXPIRY — which is the whole difference from a
 * competitor ad. These files are ours, public, and permanent under
 * /ad-templates, so one same-origin path serves as the fetch url, the preview
 * and the source. Nothing here needs proxying: mediaProxy exists because Meta's
 * hosts are what ad blockers target, and ours is not one of them.
 */
export function templateRefPayload(template) {
  const url = templateImageUrl(template.id);
  return {
    source: "template",
    // ⚠️ PREFIXED, BECAUSE THIS BECOMES THE DRAFT ROW'S IDENTITY. attachResearchReference
    // builds `ref:${id}` and dedupes on it, so a template id must not be able to
    // collide with a research ad id in the same composer.
    id: `tpl:${template.id}`,
    sourceUrl: url,
    fetchUrl: url,
    // The grid is already drawing this exact file, so the composer's thumbnail
    // paints from cache in the same frame as the click.
    previewUrl: url,
    // The shot, not the id: the composer shows this as a #token, and
    // "#Before-and-after" tells the owner what they attached where
    // "#home-living-08" tells them nothing. attachResearchReference sanitises it
    // and suffixes on collision, which matters here because one shot name
    // repeats across industries.
    name: template.shot,
  };
}
