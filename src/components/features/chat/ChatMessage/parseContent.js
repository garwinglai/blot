/**
 * Parse content to highlight @, #, / mentions
 * @param {string} content - Message content to parse
 * @returns {Array<{type: string, content: string, trigger?: string, mentionType?: string}>}
 */
export function parseContent(content) {
  const mentionRegex = /([@/])([^\s]+)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = mentionRegex.exec(content)) !== null) {
    const trigger = match[1];

    // Add text before mention
    if (match.index > lastIndex) {
      parts.push({
        type: "text",
        content: content.slice(lastIndex, match.index),
      });
    }

    // Add mention
    const mentionType = trigger === "@" ? "asset" : "integration";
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
