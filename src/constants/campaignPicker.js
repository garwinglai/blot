/**
 * How many campaigns the chat campaign picker carries per page.
 *
 * The tool result is both what the model reads and what gets persisted on the
 * message, so shipping every campaign an account has ever run (archived ones
 * included) would be paid for on every later turn of the conversation. The tool
 * sends the first page plus a true total; the picker pulls the rest from
 * /api/ads/meta/campaigns only if the user scrolls or searches past it.
 */
export const CAMPAIGN_PICKER_PAGE_SIZE = 50;
