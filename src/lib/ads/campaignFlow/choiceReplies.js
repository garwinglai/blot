/**
 * The words a tapped choice in the campaign chat sends. Matched exactly on the server, so
 * a tap needs no model, and known to the chat, so a choice Blot wrote with the wrong
 * address still renders as the tab it is. No imports: the chat bundle reads it too.
 */
export const DESTINATION_REPLIES = Object.freeze({ WEBSITE: "Send leads to my website", INSTANT_FORM: "Use an Instant Form" });

export const CHOICE_REPLIES = Object.freeze(Object.values(DESTINATION_REPLIES));
