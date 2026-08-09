/**
 * list_campaigns tool — fetch user's Meta campaigns for selection.
 * Returns a prompt_for_choice payload so the UI renders a campaign picker.
 *
 * When the user has more than one Meta ad account connected and hasn't picked
 * one yet, this surfaces an ad-account picker FIRST. Without that, campaigns
 * would silently come from whichever account getMetaIntegration() resolved
 * (effectively the first row), hiding the other accounts' campaigns.
 */

import { tool } from "ai";
import { z } from "zod";
import { buildCampaignPicker } from "@/lib/ads/business/buildCampaignPicker";

function createListCampaignsTool(context = {}) {
  const { supabase, userId, selectedAdAccountId = null } = context;

  return tool({
    description:
      "List the user's Meta ad campaigns so they can pick one to analyze. " +
      "Call when the user asks about campaign performance and no specific campaign is being discussed. " +
      "Do not call if campaign context is already loaded in the system prompt.",
    inputSchema: z.object({}),
    execute: async () => {
      try {
        // Account disambiguation: if multiple accounts are connected and none
        // has been chosen this turn, ask which one before listing campaigns.
        if (!selectedAdAccountId && supabase && userId) {
          const { listMetaAdAccounts } = await import("@/lib/utils/getMetaAdAccounts");
          const { accounts } = await listMetaAdAccounts(supabase, userId);
          if (accounts.length > 1) {
            return JSON.stringify({
              prompt_for_choice: "ad_account_selection",
              accounts,
              display_text: "Which ad account do you want to use?",
            });
          }
        }

        const { getMetaIntegration } = await import("@/lib/utils/getMetaIntegration");
        const { integration, error } = await getMetaIntegration(selectedAdAccountId);

        if (error || !integration) {
          return JSON.stringify({ error: error || "No Meta account connected." });
        }

        const { access_token, ad_account_id } = integration;

        // No status filter — the shared default (services/meta/statusFilters.js) is the
        // live account and leaves archived campaigns out. It also widens what the old
        // hard-coded ACTIVE/PAUSED pair allowed: a pushed-but-not-live campaign used to
        // be invisible to the analyst, and now it can be picked like any other.
        const { getCampaigns } = await import("@/services/meta/campaigns/read");
        const campaigns = await getCampaigns(access_token, ad_account_id);

        if (!campaigns?.length) {
          return JSON.stringify({
            error: "No campaigns found. Create a campaign first, then come back for analysis.",
          });
        }

        // First page only. The picker loads the rest from /api/ads/meta/campaigns
        // when the user scrolls or searches past it, so a long-running account
        // doesn't pay for its whole campaign history on every turn.
        return JSON.stringify(buildCampaignPicker(campaigns, { adAccountId: ad_account_id }));
      } catch (err) {
        console.error("[list_campaigns] Error:", err.message);
        return JSON.stringify({ error: err.message || "Failed to load campaigns" });
      }
    },
  });
}

export { createListCampaignsTool };
