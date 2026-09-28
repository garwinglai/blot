/**
 * The owner's Meta account: which account, what the pixel records, what they have run.
 *
 * "Not connected", "connected to several accounts" and "connected with no pixel" are
 * different facts and each gets its own state, because saying "I can't see your
 * account" to someone with two connected accounts is false. Past campaigns go through
 * selectPastEvidence (relevance + reliability floors) and are also grouped by declared
 * objective. Pixel counts arrive already resolved through the owner's mapping. Pure.
 */
import { pixelSignal, pastObjectives, observedDelivery } from "@/lib/ads/business/conversionEvidence";
import { selectPastEvidence } from "@/lib/ads/business/pastEvidence";

export function buildAccountSection({
  account = null, pixelChoice = null, pixelVolumes = null,
  pastAdSets = null, pastRelevance = null, productId = null, taggedProductNames = null,
  objective = null, dailyBudgetCents = null, pinnedCampaignId = null, currency = "USD", pixelUnmapped = false,
  customerLists = null, repeatRatePct = null,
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

  const past = connected && Array.isArray(pastAdSets) ? pastSection() : null;
  // What the account pays to be seen, from every ad set it has run — including the ones
  // set aside above, whose conversions are too few to average but whose impressions are
  // not. It is the one leg of a cost projection this account can answer from its own
  // history instead of a category estimate.
  const delivery = connected && Array.isArray(pastAdSets) ? observedDelivery(pastAdSets, currency) : null;

  /**
   * Totals by objective cover only the ad sets the evidence floors kept. Averaging the
   * ones set aside as too thin blends a $345 lead with a $5 one into a cost nobody paid,
   * and Blot quoted that average as their history. Set-aside campaigns still arrive one
   * by one, each with why it can't be planned from.
   */
  function pastSection() {
    const evidence = selectPastEvidence({
      pastAdSets, relevance: pastRelevance, objective, pinnedCampaignId,
      productId, productNames: taggedProductNames, currency,
    });
    const keptIds = new Set((evidence.used || []).map((u) => u.ad_set_id));
    const kept = pastAdSets.filter((r) => keptIds.has(r?.ad_set_id));
    return kept.length ? { ...evidence, by_objective: pastObjectives(kept, currency, dailyBudgetCents) } : evidence;
  }

  /**
   * Their past customers, as Meta can reach them. Facts, never a verdict: whether a list is
   * worth excluding from prospecting or worth its own retention ad set is the strategy's
   * call, and it can only make it from what is here. `viability` is Meta's match count in
   * the tiers the rest of the app uses (skip under 100, marginal under 500, useful, strong
   * from 10,000).
   */
  const customers = connected ? {
    lists: (customerLists || []).map((l) => ({
      id: l.id,
      name: l.name,
      source: l.source,
      customers_uploaded: l.row_count,
      people_matched_on_meta: l.meta_match_count,
      viability: l.meta_viability || "processing",
      reachable: Boolean(l.past_customers_audience_id),
      has_lookalike: Boolean(l.lookalike_audience_id),
    })),
    repeat_purchase_rate_pct: repeatRatePct,
  } : null;

  const missing = [];
  if (!connected && !choosingAccount) missing.push("meta_connection");
  if (choosingAccount) missing.push("ad_account_choice");
  if (pixel.state === "choose") missing.push("pixel_choice");
  if (pixelUnmapped) missing.push("pixel_mapping");
  if (past?.ask_which) missing.push("past_campaign_choice");

  return { meta, pixel, past, delivery, customers, missing };
}
