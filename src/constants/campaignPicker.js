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

/**
 * The picker intent that means "this is the past campaign my new plan should be read
 * against" — NOT "do something to this campaign".
 *
 * ⚠️ IT IS EXCLUDED FROM EVERY BRANCH THAT PUTS A PICKED CAMPAIGN IN SCOPE. Campaign
 * context is the one switch that buys Opus and the deep effort tier and swings the turn
 * onto the analyst path, so treating a baseline pick as a campaign in scope would
 * abandon the plan mid-flow and run a report on a dead campaign instead.
 */
export const CAMPAIGN_BASELINE_INTENT = "campaign_baseline";
