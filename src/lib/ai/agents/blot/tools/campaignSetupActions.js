/**
 * The actions behind campaign_setup, each over the record writers the step machine used, so the
 * records (and everything that reads them: the build, the ad writer, the panels) stay the same.
 */
import { tool } from "ai";
import { z } from "zod";
import { saveSetup } from "@/lib/ads/campaignFlow/setup/saveSetup";
import { readResearch as readResearchRecord, markContinuedWithout, refreshSharedCreatives } from "@/lib/ads/campaignFlow/research/researchRecord";
import { splitAskedGaps } from "@/lib/ads/campaignFlow/research/gaps";
import { gapPickerCard } from "@/lib/ads/campaignFlow/gapPicker";
import { persistOffer } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { findPageDiscount } from "@/lib/ads/campaignFlow/offer/pageDiscount";
import { persistOwnAdsAnswer, persistReconcileDecision, readOwnAdsRecord } from "@/lib/ads/campaignFlow/ownAds/ownAdsRecord";
import { creativePlan } from "@/lib/ads/campaignFlow/ownAds/creativePlan";
import { mergeConversationKey } from "@/lib/ads/campaignFlow/mergeConversationKey";

const num = (d) => z.number().optional().describe(d);
const quote = (d) => z.string().optional().describe(d);
export const SAVE_FIELDS = {
  budget_amount: num("The amount they said they will spend, as they wrote it."),
  budget_period: z.enum(["day", "week", "month"]).optional().describe("What that amount covers."),
  budget_deferred_quote: quote("Their exact words handing the budget to you."),
  goal: quote("What they want more of, in a few plain words."),
  goal_quote: quote("Their exact words the goal came from."),
  goal_deferred_quote: quote("Their exact words handing the goal to you."),
  objective_named: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).optional().describe("Only when they named a campaign type outright."),
  objective_quote: quote("Their exact words naming it."),
  close_rate_pct: num("The percent of leads they say become customers (25 for '1 in 4')."),
  lead_value_amount: num("What they say one lead is worth."),
  subscriber_months: num("How many months they say a subscriber keeps paying."),
  lifetime_value_amount: num("What they say a customer is worth over their whole time."),
  cost_per_result_amount: num("What a sale or lead actually costs them on their own ads today."),
  margin_pct: num("The profit margin percent they stated."),
  unit_cost_amount: num("What one unit costs them to make or deliver."),
  product_type: z.enum(["physical_product", "digital_product", "service", "subscription"]).optional(),
  product_type_quote: quote("Their exact words saying what kind of product it is."),
  lead_destination: z.enum(["website", "instant_form"]).optional().describe("Only when they chose where leads land."),
  skip_product_questions: z.boolean().optional().describe("True when they told you to go on without the product details you asked for."),
};

const now = () => new Date().toISOString();
const io = (ctx) => ({ supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation });
const research = (ctx) => readResearchRecord(ctx.conversation, { productId: ctx.campaignSetup?.productId });

export function setupActionTools(ctx = {}) {
  const campaign = ctx.campaignSetup || {};
  return {
    /**
     * ⚠️ THE DOOR FROM WORDS INTO A CAMPAIGN (step 5, 2026-10-31). The classifier used to be the only
     * way "run ads for @X" started a build. Blot decides now, and this writes the same flag the
     * "+ Campaign" button writes. With a plan or a campaign already in play, a new one belongs in a
     * new chat, so it hands back the card that opens one.
     */
    start: tool({
      inputSchema: z.object({ reason: z.string().optional().describe("In a few words, what they asked for.") }),
      execute: async ({ reason } = {}) => {
        // A plan already in this chat, or a chat about one campaign: a new one gets its own chat. A
        // campaign merely open in the panel is something they are looking at (step 7).
        if (ctx.planId || ctx.pinnedCampaign) {
          return { suggest_new_chat: true, detected_product: campaign.productTitle || null, reason: reason || "A new campaign gets its own chat, so this one stays on the campaign it is about." };
        }
        await mergeConversationKey({ ...io(ctx), key: "build_method", mutate: (existing) => existing || { asked_at: now(), choice: "blot" } });
        ctx.building = true;
        ctx.campaignIntent = true;
        return { started: true, next: campaign.productId ? "Save what they said (action save)." : "Ask which product: they pick it by typing @." };
      },
    }),
    save: tool({ inputSchema: z.object(SAVE_FIELDS), execute: (input) => saveSetup({ io: io(ctx), campaign, input, nowIso: now() }) }),
    refresh: tool({ inputSchema: z.object({}), execute: () => saveSetup({ io: io(ctx), campaign, input: {}, refresh: true, nowIso: now() }) }),
    ask_card: tool({
      inputSchema: z.object({}),
      execute: async () => {
        const r = research(ctx);
        const card = r && gapPickerCard({ ...r, gaps: splitAskedGaps(r.gaps).asked });
        return card ? { ...card, prompt_for_choice: card.type } : { error: "no_card", why: "No open question here is answered with a card." };
      },
    }),
    continue_without: tool({ inputSchema: z.object({}), execute: async () => { await markContinuedWithout({ ...io(ctx), nowIso: now() }); return { ok: true, note: "The open questions are skipped; say what you will assume instead in the handoff." }; } }),
    offer: tool({
      inputSchema: z.object({ offer_text: z.string().optional().describe("The money-off offer exactly as the page or the owner worded it. Leave off when there is none.") }),
      execute: async ({ offer_text }) => {
        const text = String(offer_text || "").trim();
        const page = findPageDiscount(research(ctx));
        const owner = (campaign.transcript || []).filter((m) => m?.role === "user").map((m) => String(m.content || "")).join(" ");
        const figure = text.match(/\d+\s*%|\$\s*\d+/)?.[0]?.replace(/\s/g, "");
        if (text && figure && !(page || "").replace(/\s/g, "").includes(figure) && !owner.replace(/\s/g, "").includes(figure)) {
          return { error: "invented_offer", why: `Neither their page nor their messages say ${figure}. Never put a discount in an ad they did not give.` };
        }
        await persistOffer({ ...io(ctx), productId: campaign.productId, offer: text ? { text, source: page && page.includes(text) ? "page_confirmed" : "owner" } : null, nowIso: now() });
        return { ok: true, offer: text || "none" };
      },
    }),
    own_ads: tool({
      inputSchema: z.object({
        answer: z.enum(["shared", "generate"]).optional().describe("shared: they gave ads of their own (asset_ids); generate: Blot makes them all."),
        asset_ids: z.array(z.string()).optional().describe("Their own finished ads, by asset id from [SHARED IMAGES]."),
        count_decision: z.enum(["keep", "fill", "drop"]).optional().describe("When their ads are fewer or more than the budget reads: keep them as they are, fill the rest, or drop some."),
        drop_asset_ids: z.array(z.string()).optional(),
      }),
      execute: async ({ answer, asset_ids = [], count_decision, drop_asset_ids = [] }) => {
        if (answer) {
          if (answer === "shared") await refreshSharedCreatives({ ...io(ctx), productId: campaign.productId, ...campaign.gatherArgs }).catch(() => {});
          await persistOwnAdsAnswer({ ...io(ctx), productId: campaign.productId, answer, items: asset_ids.map((id) => ({ key: id, source: "own_ad", asset_id: id })), nowIso: now() });
        }
        const plan = creativePlan({ ownAds: readOwnAdsRecord(ctx.conversation, { productId: campaign.productId }), research: research(ctx) });
        if (count_decision && plan?.gap) await persistReconcileDecision({ ...io(ctx), decision: count_decision === "drop" ? "dropped" : count_decision, dropped: drop_asset_ids, ownCount: plan.own, nowIso: now() });
        return { ok: true, budget_reads: plan?.target ?? null, theirs: plan?.own ?? asset_ids.length, gap: plan?.gap || null };
      },
    }),
  };
}
