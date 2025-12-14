/**
 * Parse content to highlight @, #, / mentions
 * @param {string} content - Message content to parse
 * @returns {Array<{type: string, content: string, trigger?: string, mentionType?: string}>}
 */
export function parseContent(content) {
  const mentionRegex = /([@#/])([^\s]+)/g;
  // Hex color pattern: exactly 3 or 6 hex digits (e.g., fff, 000000, F4A798)
  const hexColorPattern = /^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = mentionRegex.exec(content)) !== null) {
    const trigger = match[1];
    const mentionName = match[2];

    // Skip hex colors for # trigger (e.g., #000000, #fff, #F4A798)
    if (trigger === "#" && hexColorPattern.test(mentionName)) {
      continue;
    }

    // Add text before mention
    if (match.index > lastIndex) {
      parts.push({
        type: "text",
        content: content.slice(lastIndex, match.index),
      });
    }

    // Add mention
    const mentionType =
      trigger === "@" ? "asset" : trigger === "#" ? "brand" : "integration";
    parts.push({
      type: "mention",
      trigger,
      mentionType,
      content: match[0],
    });

    lastIndex = match.index + match[0].length;
  }

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push({
      type: "text",
      content: content.slice(lastIndex),
    });
  }

  return parts;
}
