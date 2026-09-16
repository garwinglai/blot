/**
 * A campaign open in the panel while this chat builds a different, new one.
 *
 * The chip above the chat tells the owner Blot can see the open panel, so Blot gets the
 * campaign's brief and can answer about it. Framed as reference so it never becomes the
 * campaign being built: its ad sets, budget and ads belong to that campaign, not this one.
 *
 * @param {string|null} name — the open campaign's name
 * @param {string} [brief] — its campaign context (assemblePanelContext)
 * @returns {string}
 */
export function onScreenCampaignNote(name, brief = "") {
  const which = name ? `the campaign "${name}"` : "another campaign";
  const note = `[OPEN IN THE PANEL, FOR REFERENCE] The owner has ${which} open beside this chat, and its details are below, so you can answer questions about it. It is not the campaign this chat is building. Never treat its ad sets, budget or ads as the new campaign's, and only bring it up when they ask about it. If they want to change it, say this chat is building the new campaign and that one can be worked on in its own chat.`;
  return brief ? `${note}\n${brief.trim()}` : note;
}
