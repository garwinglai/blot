/**
 * "Is this the turn that starts a Blot build?" — the one condition that decides
 * whether a campaign asked for in chat is stamped as Blot's to build.
 *
 * Asking in chat is the ask. The chat used to answer a campaign request with a
 * two-button fork ("Have Blot generate" / "You build the campaign"), which cost a
 * round trip to say the thing the owner had already said by typing it to Blot.
 * Now the chat path IS the Blot-builds path: the choice is recorded and the same
 * turn carries on into the build. The manual builder is still one tap away from
 * "+ Campaign", where a modal asks the fork before any chat exists.
 *
 * A pure predicate, kept out of the route handler because every clause here is a
 * way this could stamp something already in flight, and those are worth pinning in
 * tests rather than re-reading a 1200-line handler for.
 *
 * @param {Object} args
 * @param {string} args.classifiedMode — classifyMode's verdict for this turn
 * @param {string|null} args.campaignId — the chat is pinned to a live campaign
 * @param {boolean} args.midPlanLock — an intake is part-answered
 * @param {boolean} args.hasPlanInConversation — a plan or draft already lives here
 * @param {boolean} args.campaignOnScreen — a campaign or draft is open beside the chat
 * @param {boolean} args.newCampaignIntent — classifyMode read the ask as a NEW campaign
 * @param {boolean} args.alreadyRecorded — this chat already has a build method
 * @param {boolean} args.pickedThisTurn — the turn arrived carrying the choice
 */
export function startsBlotBuild({
  classifiedMode,
  campaignId = null,
  midPlanLock = false,
  hasPlanInConversation = false,
  campaignOnScreen = false,
  newCampaignIntent = false,
  alreadyRecorded = false,
  pickedThisTurn = false,
} = {}) {
  if (classifiedMode !== "plan") return false;
  // Pinned to a campaign — that chat analyzes, it never starts one.
  if (campaignId) return false;
  // Something is already underway, so it has a builder: Blot mid-intake, or a plan
  // in the thread. Intake classifies as plan intent turn after turn, which is exactly
  // how a re-stamp would land mid-answer and reset what the chat is about.
  if (midPlanLock || hasPlanInConversation) return false;
  // A campaign is open and the ask is about it ("fill in the rest"): it has a builder
  // already. Being on screen alone decides nothing. "Create a campaign" with an old
  // draft open is a new campaign, and Blot builds it.
  if (campaignOnScreen && !newCampaignIntent) return false;
  // Recorded once per chat, and the "+ Campaign" modal's handoff arrives with it
  // already answered.
  if (alreadyRecorded || pickedThisTurn) return false;
  return true;
}
