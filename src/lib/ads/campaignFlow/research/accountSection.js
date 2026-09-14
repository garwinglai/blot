/**
 * The owner's Meta account: which account, what the pixel records, what they have run.
 *
 * "Not connected", "connected to several accounts" and "connected with no pixel" are
 * different facts and each gets its own state, because saying "I can't see your
 * account" to someone with two connected accounts is false. Past campaigns go through
 * selectPastEvidence (relevance + reliability floors) and are also grouped by declared
 * objective. Pixel counts arrive already resolved through the owner's mapping. Pure.
 */
import { pixelSignal, pastObjectives } from "@/lib/ads/business/conversionEvidence";
import { selectPastEvidence } from "@/lib/ads/business/pastEvidence";

export function buildAccountSection({
  account = null, pixelChoice = null, pixelVolumes = null,
  pastAdSets = null, pastRelevance = null, productId = null, taggedProductNames = null,
  objective = null, dailyBudgetCents = null, pinnedCampaignId = null, currency = "USD", pixelUnmapped = false,
} = {}) {
  const connected = Boolean(account?.integration);
  const choosingAccount = !connected && Boolean(account?.needsChoice);

  const meta = {
    connected,
    account_name: account?.integration?.metadata?.ad_account_name || null,
    // Already shaped by toAdAccountChoice: { id, name, currency }.
    choose_account: choosingAccount ? account.accounts || [] : null,
  };

  const pixel = !connected ? { state: choosingAccount ? "account_not_chosen" : "not_connected" }
    : pixelChoice?.state === "choose"
      ? { state: "choose", pixels: (pixelChoice.pixels || []).map((p) => ({ id: p.id, name: p.name || null, recency: p.recency || null })) }
      : pixelChoice?.state === "none" ? { state: "none_assigned" }
        : pixelVolumes ? { state: "read", ...pixelSignal(pixelVolumes) }
          : { state: "unreadable" };

  const past = connected && Array.isArray(pastAdSets)
    ? {
      ...selectPastEvidence({
        pastAdSets, relevance: pastRelevance, objective, pinnedCampaignId,
        productId, productNames: taggedProductNames, currency,
      }),
      by_objective: pastObjectives(pastAdSets, currency, dailyBudgetCents),
    }
    : null;

  const missing = [];
  if (!connected && !choosingAccount) missing.push("meta_connection");
  if (choosingAccount) missing.push("ad_account_choice");
  if (pixel.state === "choose") missing.push("pixel_choice");
  if (pixelUnmapped) missing.push("pixel_mapping");
  if (past?.ask_which) missing.push("past_campaign_choice");

  return { meta, pixel, past, missing };
}
