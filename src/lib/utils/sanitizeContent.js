/**
 * Finalize raw AI-generated text for display. Two cleanups, both applied at
 * the post-stream boundary every assistant reply passes through (streamHandler,
 * runBlot, runIntakeTurn, chatStream*):
 *
 *   1. Strip leaked XML blocks — <function_calls>, <step>, <result>,
 *      <output>, <tool_call>, <invoke>, plus any snake_case tag (every Blot
 *      tool name is snake_case, e.g. propose_plan_document, and the model
 *      occasionally hallucinates a tool call as inline XML). Snake_case tags
 *      never appear in legitimate prose or HTML, so this is safe.
 *   2. Normalize AI punctuation via stripBannedFromText — em/en dashes,
 *      semicolons, tildes, ellipses, curly quotes — per Blot's voice rules.
 *      This is THE source-of-truth chokepoint for LLM prose: the deterministic
 *      preamble path already routes through stripBanned/voicePrimitives, so
 *      doing it here makes every word Blot prints obey the same rule.
 *      Code blocks and URLs are protected (see stripBannedFromText).
 */

import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";

const TAG_NAMES = "function_calls|function_result|function_results|step|result|output|tool_call|tool_result|invoke|parameter|antml:\\w+";
const XML_BLOCK_RE = new RegExp(`<(${TAG_NAMES})[^>]*>[\\s\\S]*?<\\/\\1>\\s*`, "gi");
const SELF_CLOSING_RE = new RegExp(`<(${TAG_NAMES})[^>]*\\/>\\s*`, "gi");
const ORPHAN_TAGS_RE = new RegExp(`<\\/?(${TAG_NAMES})[^>]*>\\s*`, "gi");

// Snake_case catch-all: <foo_bar>...</foo_bar>, <foo_bar />, or orphan <foo_bar>.
// Requires at least one underscore so single-word HTML tags (<div>, <p>) and
// custom elements with hyphens (<my-card>) are never touched.
const SNAKE_TAG_NAME = "[a-z][a-z0-9]*(?:_[a-z0-9]+)+";
const SNAKE_BLOCK_RE = new RegExp(`<(${SNAKE_TAG_NAME})[^>]*>[\\s\\S]*?<\\/\\1>\\s*`, "gi");
const SNAKE_SELF_CLOSING_RE = new RegExp(`<${SNAKE_TAG_NAME}[^>]*\\/>\\s*`, "gi");
const SNAKE_ORPHAN_RE = new RegExp(`<\\/?${SNAKE_TAG_NAME}[^>]*>\\s*`, "gi");

/**
 * Remove leaked XML from AI text output.
 * @param {string} text
 * @returns {string}
 */
export function stripXmlFromContent(text) {
  if (!text) return text;
  const withoutXml = text
    .replace(XML_BLOCK_RE, "")
    .replace(SELF_CLOSING_RE, "")
    .replace(ORPHAN_TAGS_RE, "")
    .replace(SNAKE_BLOCK_RE, "")
    .replace(SNAKE_SELF_CLOSING_RE, "")
    .replace(SNAKE_ORPHAN_RE, "")
    .trim();
  return stripBannedFromText(withoutXml);
}

// Markdown image: ![alt](url). Alt holds no "]", url holds no ")" — true for
// the signed storage URLs we emit (base64url tokens use - and _, never parens).
const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\([^)]*\)\s*/g;

/**
 * Drop markdown images the model echoed into its narration when that image is
 * already shown as a generated-image card (the canonical, saveable surface).
 *
 * The image tools return the result URL in their tool result, and the model
 * often parrots it back as ![alt](url) — rendering the SAME image a second time
 * below the card (see ChatMessage: GeneratedImageList + the markdown renderer).
 * The card is the source of truth, so the prose copy is always redundant.
 *
 * Targeted by the entry id (stable, present in the URL path, token-independent),
 * falling back to the full url — so a model-authored inline image that ISN'T a
 * generated result (a logo, a #-asset thumbnail) is never touched.
 *
 * @param {string} text
 * @param {Array<{id?: string, url?: string}>} generatedImages
 * @returns {string}
 */
export function stripGeneratedImageMarkdown(text, generatedImages) {
  if (!text || !Array.isArray(generatedImages) || generatedImages.length === 0) {
    return text;
  }
  const keys = generatedImages.flatMap((e) => [e?.id, e?.url]).filter(Boolean);
  if (keys.length === 0) return text;
  return text
    .replace(MARKDOWN_IMAGE_RE, (match) =>
      keys.some((k) => match.includes(k)) ? "" : match,
    )
    .trim();
}
