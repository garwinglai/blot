/**
 * Strip leaked XML blocks from AI-generated text.
 * Handles <function_calls>, <step>, <result>, <output>, <tool_call>, <invoke>, etc.
 * Applied post-stream to avoid partial-chunk issues.
 *
 * Also strips snake_case-named tags — every Blot tool name uses snake_case
 * (confirm_campaign_intent, propose_plan_document, ask_budget_confirm, etc.),
 * and the model occasionally hallucinates tool invocations as inline XML
 * instead of using a real tool-call. Snake_case tags never appear in
 * legitimate prose or HTML, so this is safe.
 */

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
  return text
    .replace(XML_BLOCK_RE, "")
    .replace(SELF_CLOSING_RE, "")
    .replace(ORPHAN_TAGS_RE, "")
    .replace(SNAKE_BLOCK_RE, "")
    .replace(SNAKE_SELF_CLOSING_RE, "")
    .replace(SNAKE_ORPHAN_RE, "")
    .trim();
}
