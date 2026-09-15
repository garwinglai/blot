/**
 * A button is a full-width row, so one written inside a sentence splits the sentence around
 * it ("say done or hit [tab] and I'll build..."). That goes for reply tabs and for buttons
 * that open a panel alike. Where a button shares its paragraph with other words, the words
 * keep its label in bold and the button moves onto its own line after the paragraph. Buttons
 * written side by side each get their own line. A button already on a line of its own is
 * left where it is.
 */
import { CHOICE_REPLIES } from "@/lib/ads/campaignFlow/choiceReplies";

const BUTTON = /\[([^\]\n]+)\]\((\/action\/(?:go|say\?[^)\s]*)|\/panel\/[^)\s]*)\)/gi;

export function liftReplyTabs(md) {
  if (!md || !/\]\(\/(?:action|panel)\//i.test(md)) return md;
  return md.split(/(\n[ \t]*\n)/).map((block) => {
    const buttons = [...block.matchAll(BUTTON)].map((m) => m[0]);
    if (!buttons.length) return block;
    const words = block.replace(BUTTON, "").replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "");
    if (!/[A-Za-z0-9]/.test(words)) return buttons.length > 1 ? buttons.join("\n\n") : block;
    const prose = block.replace(BUTTON, (_, label) => `**${label}**`);
    return [prose, ...buttons].join("\n\n");
  }).join("");
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CHOICE_LINK = new RegExp(`\\[(${CHOICE_REPLIES.map(escape).join("|")})\\]\\((?!/action/)[^)\\s]*\\)`, "gi");

/** A choice Blot was given as a tab but wrote with another address (its site, say) is put back as the tab. */
export function restoreChoiceTabs(md) {
  if (!md) return md;
  return md.replace(CHOICE_LINK, (_, label) => `[${label}](/action/say?text=${encodeURIComponent(label)})`);
}
