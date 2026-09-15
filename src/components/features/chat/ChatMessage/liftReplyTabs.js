/**
 * A reply tab is a full-width row, so one written inside a sentence splits the sentence
 * around it ("say done or hit [tab] and I'll build..."). Where a tab shares its paragraph
 * with other words, the words keep its label in bold and the tab moves onto its own line
 * after the paragraph. A tab already on a line of its own is left where it is.
 */
const REPLY_TAB = /\[([^\]\n]+)\]\((\/action\/(?:go|say\?[^)\s]*))\)/gi;

export function liftReplyTabs(md) {
  if (!md || !/\]\(\/action\//i.test(md)) return md;
  return md.split(/(\n[ \t]*\n)/).map((block) => {
    const tabs = [...block.matchAll(REPLY_TAB)];
    const words = block.replace(REPLY_TAB, "").replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "");
    if (!tabs.length || !/[A-Za-z0-9]/.test(words)) return block;
    const prose = block.replace(REPLY_TAB, (_, label) => `**${label}**`);
    return [prose, ...tabs.map((t) => t[0])].join("\n\n");
  }).join("");
}
