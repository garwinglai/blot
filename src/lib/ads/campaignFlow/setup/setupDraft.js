/**
 * What the owner settled before research could run (a budget said before the goal, or both while
 * the product questions are open), kept on the conversation (JSONB, no schema change). Pure read.
 *
 * ⚠️ A CAMPAIGN RECORD LIKE THE OTHERS (campaignRecords.js). Read only by campaign_setup save, the
 * setup line said "Nothing is saved yet" right after a save, and Blot apologised to the owner for a
 * save that had worked (yardstick step 5, 2026-10-31).
 */
export const SETUP_DRAFT_KEY = "campaign_setup_intake";

export function readSetupDraft(conversation, { productId } = {}) {
  const draft = conversation?.metadata?.[SETUP_DRAFT_KEY];
  if (!draft || typeof draft !== "object") return null;
  return productId && draft.product_id !== productId ? null : draft;
}
