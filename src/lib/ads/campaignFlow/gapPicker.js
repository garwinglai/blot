/**
 * The card a gap is fixed with, when its fix is a choice rather than a panel or a sentence.
 *
 * Attached to the gaps message by the server, not by a tool the model has to remember to
 * call. One card per message: the account comes first because the pixel and the history
 * are read from it, and the rest arrive on the next read. Pure.
 */
import { CAMPAIGN_BASELINE_INTENT } from "@/constants/campaignPicker";

export function gapPickerCard(research) {
  const open = new Set((research?.gaps || []).map((g) => g.id));
  const account = research?.sections?.account;

  if (open.has("ad_account_choice") && account?.meta?.choose_account?.length) {
    return {
      type: "ad_account_selection",
      accounts: account.meta.choose_account,
      display_text: "Which ad account is this campaign for?",
      reply_text: "Use {name} for this campaign.",
    };
  }
  if (open.has("pixel_mapping")) return { type: "pixel_event_map" };
  if (open.has("past_campaign_choice") && account?.past?.candidates?.length) {
    return {
      type: "campaign_selection",
      campaigns: account.past.candidates,
      total_count: account.past.candidates.length,
      intent: CAMPAIGN_BASELINE_INTENT,
      display_text: "Which past campaign is the fair comparison for this one?",
      reply_text: "Compare against {name}.",
    };
  }
  return null;
}
