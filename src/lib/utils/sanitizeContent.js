/**
 * Strip leaked XML blocks from AI-generated text.
 * Handles <function_calls>, <step>, <result>, <output>, <tool_call>, <invoke>, etc.
 * Applied post-stream to avoid partial-chunk issues.
 */

const TAG_NAMES = "function_calls|function_result|function_results|step|result|output|tool_call|tool_result|invoke|parameter|antml:\\w+";
const XML_BLOCK_RE = new RegExp(`<(${TAG_NAMES})[^>]*>[\\s\\S]*?<\\/\\1>\\s*`, "gi");
const SELF_CLOSING_RE = new RegExp(`<(${TAG_NAMES})[^>]*\\/>\\s*`, "gi");
const ORPHAN_TAGS_RE = new RegExp(`<\\/?(${TAG_NAMES})[^>]*>\\s*`, "gi");

/**
 * Remove leaked XML from AI text output.
 * @param {string} text
 * @returns {string}
 */
export function stripXmlFromContent(text) {
  if (!text) return text;
  return text
    .replace(XML_BLOCK_RE, "")
    .replace(SELF_CLOSING_RE, "")
    .replace(ORPHAN_TAGS_RE, "")
    .trim();
}
