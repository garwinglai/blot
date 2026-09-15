/**
 * A reply tab is a full-width row, so one written inside a sentence splits the sentence
 * around it ("say done or hit [tab] and I'll build..."). Where a tab shares its paragraph
 * with other words, the words keep its label in bold and the tab moves onto its own line
 * after the paragraph. A tab already on a line of its own is left where it is.
 */
import { CHOICE_REPLIES } from "@/lib/ads/campaignFlow/choiceReplies";

const REPLY_TAB = /\[([^\]\n]+)\]\((\/action\/(?:go|say\?[^)\s]*))\)/gi;
const PANEL_LINK = /\[[^\]\n]+\]\(\/panel\/[^)\s]*\)/gi;
const BUTTON = new RegExp(`${PANEL_LINK.source}|${REPLY_TAB.source}`, "gi");

export function liftReplyTabs(md) {
  if (!md || !/\]\(\/action\//i.test(md)) return md;
  return md.split(/(\n[ \t]*\n)/).map((block) => {
    const tabs = [...block.matchAll(REPLY_TAB)];
    if (!tabs.length) return block;
    const words = block.replace(BUTTON, "").replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "");
    if (!/[A-Za-z0-9]/.test(words)) {
      // Only buttons: a panel button and a tab written side by side each get their own line.
      const buttons = [...block.matchAll(BUTTON)].map((m) => m[0]);
      return buttons.length > 1 && /\]\(\/panel\//i.test(block) ? buttons.join("\n\n") : block;
    }
    const prose = block.replace(REPLY_TAB, (_, label) => `**${label}**`);
    return [prose, ...tabs.map((t) => t[0])].join("\n\n");
  }).join("");
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CHOICE_LINK = new RegExp(`\\[(${CHOICE_REPLIES.map(escape).join("|")})\\]\\((?!/action/)[^)\\s]*\\)`, "gi");

/** A choice Blot was given as a tab but wrote with another address (its site, say) is put back as the tab. */
export function restoreChoiceTabs(md) {
  if (!md) return md;
  return md.replace(CHOICE_LINK, (_, label) => `[${label}](/action/say?text=${encodeURIComponent(label)})`);
}
