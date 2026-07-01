/**
 * Panel chat-scope registry — the single source of truth for which panels Blot can chat about and
 * how the context chip labels them. Both the client chip (ChatContextChip) and the scope
 * reconciliation (WorkspaceContext) read this, so the chip and the server-side panel context can
 * never disagree about what Blot is "looking at."
 *
 * A panel "owns a scope" ONLY when Blot actually has context for it — otherwise the chip would
 * promise something the chat can't deliver. As new panel context builders land (assets, a campaigns
 * overview), add them here and they light up in one place.
 */

/**
 * Given the panel being opened and its data, return the chat scope to set — or null to CLEAR the
 * chip (scope-less panels, and the bare campaigns list which has no builder yet). Called on every
 * navigation so the chip and context always track the panel the user is actually on.
 *
 * @param {string} panel
 * @param {Object} [data] — the panel's open data (campaignId, campaignName, planId, ...)
 * @returns {Object|null}
 */
export function deriveChatScope(panel, data = {}) {
  switch (panel) {
    case "campaigns":
      // A specific campaign opens the detail (assembleCampaignContext); the bare list opens the
      // account overview (assembleCampaignsOverview) — both have context, so both scope.
      return data.campaignId
        ? { panel, campaignId: data.campaignId, campaignName: data.campaignName || null }
        : { panel };
    case "plan":
      // A specific plan opens the detail (assembleCampaignContext); the bare list opens the plans
      // overview (assemblePlansOverview) — both have context, so both scope.
      return data.campaignId
        ? { panel, campaignId: data.campaignId, campaignName: data.campaignName || null }
        : { panel };
    case "products":
      return { panel };
    case "brandkit":
      // Brand context already flows on every turn; the scope just makes it explicit in the chip.
      return { panel };
    case "assets":
      // Asset-library inventory context (assembleAssetsContext).
      return { panel };
    default:
      // canvas, settings, and the bare campaigns/plans lists have no builder yet → no chip.
      return null;
  }
}

/**
 * The chip's entity label ("Products", "Brand kit", a campaign name). Returns null to hide the chip.
 * Takes the campaigns list so a campaign scope that never carried a name can still resolve one.
 *
 * @param {Object|null} scope — the current chatScope
 * @param {Array} [campaigns] — the campaigns list (for name fallback)
 * @returns {string|null}
 */
export function chatScopeLabel(scope, campaigns = []) {
  if (!scope?.panel) return null;
  switch (scope.panel) {
    case "campaigns": {
      if (scope.campaignName) return scope.campaignName;
      if (!scope.campaignId) return "Campaigns"; // the list overview
      const match = (campaigns || []).find(
        (c) => c.id === scope.campaignId || c.meta_campaign_id === scope.campaignId,
      );
      return match?.name || "Campaign";
    }
    case "plan": {
      if (scope.campaignName) return scope.campaignName;
      if (!scope.campaignId) return "Plans"; // the plans list overview
      const match = (campaigns || []).find(
        (c) => c.id === scope.campaignId || c.meta_campaign_id === scope.campaignId,
      );
      return match?.name || "Plan";
    }
    case "products":
      return "Products";
    case "brandkit":
      return "Brand kit";
    case "assets":
      return "Assets";
    default:
      return null;
  }
}
