/**
 * "Who builds this campaign?" — the one condition that decides whether the chat
 * asks the fork the "+ Campaign" button asks in a modal.
 *
 * A pure predicate, kept out of the route handler because every clause here is a
 * way the card could interrupt something already in flight, and those are worth
 * pinning in tests rather than re-reading a 1200-line handler for.
 *
 * @param {Object} args
 * @param {string} args.classifiedMode — classifyMode's verdict for this turn
 * @param {string|null} args.campaignId — the chat is pinned to a live campaign
 * @param {boolean} args.midPlanLock — an intake is part-answered
 * @param {boolean} args.hasPlanInConversation — a plan or draft already lives here
 * @param {boolean} args.campaignOnScreen — a campaign or draft is open beside the chat
 * @param {boolean} args.newCampaignIntent — classifyMode read the ask as a NEW campaign
 * @param {boolean} args.alreadyAsked — the card went up earlier in this chat
 * @param {boolean} args.pickedThisTurn — this turn IS the answer to it
 */
export function shouldAskBuildMethod({
  classifiedMode,
  campaignId = null,
  midPlanLock = false,
  hasPlanInConversation = false,
  campaignOnScreen = false,
  newCampaignIntent = false,
  alreadyAsked = false,
  pickedThisTurn = false,
} = {}) {
  if (classifiedMode !== "plan") return false;
  // Pinned to a campaign — that chat analyzes, it never starts one.
  if (campaignId) return false;
  // Something is already underway. Asking who should build it now would be
  // asking about work that has a builder: Blot mid-intake, or a plan in the thread.
  // Intake classifies as plan intent turn after turn, which is exactly how a re-ask
  // would land mid-answer.
  if (midPlanLock || hasPlanInConversation) return false;
  // A campaign is open and the ask is about it ("fill in the rest"): it has a builder
  // already. Being on screen alone decides nothing. "Create a campaign" with an old
  // draft open is a new campaign, and gets the card.
  if (campaignOnScreen && !newCampaignIntent) return false;
  // Asked once per chat. `alreadyAsked` is written the moment the card goes up,
  // so ignoring it (typing on instead of clicking) does not bring it back.
  if (alreadyAsked || pickedThisTurn) return false;
  return true;
}
