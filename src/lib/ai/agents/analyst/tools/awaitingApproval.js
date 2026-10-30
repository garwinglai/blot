/**
 * What an approval tool tells the MODEL about the card it just made.
 *
 * ⚠️ THE TOOL RESULT USED TO BE THE CARD ALONE. A tool call that returns without error reads to
 * the model as the job done, so chat told owners "Done, it's ready to approve" and once claimed a
 * card that was never made (dogfood, 2026-10-29). A voice rule did not hold it. The result now
 * says what is true: the change is lined up and nothing has run. The runtime reads only
 * `pending_action`, so this field reaches the model and nothing else.
 */
export const AWAITING_APPROVAL =
  "Lined up for the owner to approve on the card under your reply. Nothing has changed on Meta yet: it runs only when they press Approve, and they can decline it. Tell them it is ready for them to review and approve.";
