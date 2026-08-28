/**
 * Panel-context dispatcher — one entry point that maps the open panel to its context builder, so the
 * chat route doesn't grow a new if/else branch every time a panel gains context. Returns a uniform
 * shape the route wires into its two channels:
 *   - campaignContext → the analyst/campaign path (a specific campaign or plan the user opened)
 *   - knowledge       → informational panel context (catalogs + list overviews) folded into the prompt
 *
 * Detail vs list: a campaigns/plan panel WITH a campaignId is a specific entity → the full
 * campaign/plan brief (assembleCampaignContext). WITHOUT one it's the list → an account overview.
 *
 * Never throws — returns the empty shape on any failure so chat degrades gracefully.
 */

import { assembleCampaignContext } from "./buildCampaignContext";
import { assembleProductContext } from "./assembleProductContext";
import { assembleAssetsContext } from "./assembleAssetsContext";
import { assembleCampaignsOverview } from "./assembleCampaignsOverview";
import { assemblePlansOverview } from "./assemblePlansOverview";
import { assembleLandingContext } from "./assembleLandingContext";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMPTY = { campaignContext: "", knowledge: "", hasCampaignContext: false, snapshot: null };

/**
 * @param {Object} args
 * @param {Object} args.supabase — user-scoped client
 * @param {string} args.userId
 * @param {string} args.panel — the open panel (campaigns | plan | products | assets | ...)
 * @param {string|null} [args.campaignId] — sanitized campaign id when a specific entity is open
 * @param {string|null} [args.auditId] — the open landing-page analysis, when the landing panel is up
 * @param {string|null} [args.accessToken] — Meta token (campaign/plan detail live metrics)
 * @param {string|null} [args.adAccountId]
 * @param {boolean} [args.includeBreakdowns] — placement/geo/device splits (analyze turns)
 * @param {string|null} [args.timeZone]
 * @returns {Promise<{campaignContext:string, knowledge:string, hasCampaignContext:boolean, snapshot:Object|null}>}
 */
export async function assemblePanelContext({
  supabase, userId, panel, campaignId = null, auditId = null,
  accessToken = null, adAccountId = null, includeBreakdowns = false, timeZone = null,
} = {}) {
  try {
    // A specific campaign or plan → the full brief. The plan panel opens a Blot campaign by its UUID,
    // so it routes through the same builder as campaign detail (gives chat a READABLE plan brief;
    // without it the plan_data only reaches TOOLS, not the prompt).
    if ((panel === "campaigns" || panel === "plan") && campaignId) {
      const campaignContext = await assembleCampaignContext(
        supabase, userId, campaignId, accessToken, adAccountId, { includeBreakdowns, timeZone },
      );
      const { data: camp } = UUID_RE.test(campaignId)
        ? await supabase.from("campaigns").select("name").eq("id", campaignId).maybeSingle()
        : await supabase.from("campaigns").select("name").eq("meta_campaign_id", campaignId).maybeSingle();
      const kind = panel === "plan" ? "Plan" : "Campaign";
      return {
        campaignContext: campaignContext || "",
        knowledge: "",
        hasCampaignContext: !!campaignContext,
        snapshot: { panel, campaignId, label: camp?.name ? `${kind} "${camp.name}"` : `${kind} view` },
      };
    }

    // Informational panels — routed through `knowledge` (not the analyst path), so no per-entity
    // tools fire; the user is browsing, not acting on one entity.
    if (panel === "products") {
      const knowledge = await assembleProductContext(supabase, userId);
      return { ...EMPTY, knowledge: knowledge || "", snapshot: { panel, label: "Products catalog" } };
    }
    if (panel === "assets") {
      const knowledge = await assembleAssetsContext(supabase, userId);
      return { ...EMPTY, knowledge: knowledge || "", snapshot: { panel, label: "Asset library" } };
    }
    if (panel === "campaigns") { // list (no campaignId)
      const knowledge = await assembleCampaignsOverview(supabase, userId);
      return { ...EMPTY, knowledge: knowledge || "", snapshot: { panel, label: "Campaigns overview" } };
    }
    if (panel === "plan") { // plans list (no campaignId)
      const knowledge = await assemblePlansOverview(supabase, userId);
      return { ...EMPTY, knowledge: knowledge || "", snapshot: { panel, label: "Plans overview" } };
    }
    if (panel === "landing") {
      // Through `knowledge`, not campaignContext: the owner is reading a page report, not acting on
      // a campaign entity, so the per-entity analyst tools must not fire.
      const knowledge = await assembleLandingContext(supabase, userId, auditId);
      return { ...EMPTY, knowledge: knowledge || "", snapshot: { panel, label: "Landing page analysis" } };
    }

    // brandkit (brand context is always-on elsewhere), canvas, settings, defaults → no panel builder.
    return EMPTY;
  } catch (err) {
    console.error("[assemblePanelContext] failed:", err.message);
    return EMPTY;
  }
}
