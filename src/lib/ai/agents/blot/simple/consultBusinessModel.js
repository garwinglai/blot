/**
 * consult_business_model — what this business actually converts, read BEFORE the
 * objective is recommended.
 *
 * ## ⚠️ THE ONE DECISION EVERY LATER NUMBER DEPENDS ON WAS THE ONE MADE BLIND
 *
 * The goal beat's guidance tells Blot to read "what their pixel already records, what
 * they have run before" — and both of those arrive at the DIAGNOSIS beat, two rungs
 * later. The order is forced: the diagnosis refuses to run without a priced budget, and
 * the budget is priced FOR an objective. So the objective was decided on the product
 * name and the industry, and everything downstream was computed against that guess.
 *
 * Telling a model to read something it was never given does not produce caution. It
 * produces a confident guess in the shape of a reading, which is precisely what the
 * owner saw: "Assumed sales campaign before ever talking about it."
 *
 * ## ⚠️ IT TAKES NO ARGUMENTS DESCRIBING WHAT BLOT THINKS
 *
 * Same design as diagnose_campaign, for the same reason: at the moment it is called Blot
 * has not seen the pixel or the history, so any "here is my read" parameter would be a
 * guess the tool then laundered into a fact. The tool owns the facts; Blot owns what
 * they mean.
 *
 * ## ⚠️ THE CHEAP HALF ONLY. THE PAGE STAYS AT THE DIAGNOSIS.
 *
 * No landing-page audit here. A cold page read is 17-35 seconds and it is the long pole
 * of the diagnosis turn; it is also not what decides an objective. What decides an
 * objective is whether money changes hands and what the account has already done. Both
 * are about a second, and both are cached, so the diagnosis gets the history free later.
 */

import { tool } from "ai";
import { z } from "zod";

import { resolveAdAccount } from "@/lib/ads/meta/resolveAdAccount";
import { loadPastMetaAdSets } from "@/lib/ai/agents/strategist/loaders/tier2Loaders";
import { loadSection, TTL, persistCacheUpdates } from "@/lib/ai/agents/strategist/contextCache";
import { getPixelVolumes } from "@/services/meta/pixelVolumeCache";
import { standardEventVolumes, eventsFromVolumes } from "@/lib/ads/pixel/pixelEventMap";
import { buildConversionEvidence } from "@/lib/ads/business/conversionEvidence";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";
import { fieldValue } from "@/lib/ads/strategy/readStrategy";
import { resolvePixelChoiceForUser, PIXEL_STATE } from "@/lib/ads/pixel/resolvePixelChoice";
import { getPixelsForAdAccount } from "@/services/meta/pixel";

/**
 * The owner's own pixel counts, resolved through THEIR mapping.
 *
 * ⚠️ NEVER RAW EVENT NAMES. A live pixel fires "Lead | Try Free" thirty times and not
 * one is a lead — it fires on the click. Counting a name into a conversion bucket is how
 * button clicks got reported as signups, so anything the owner has not mapped counts
 * toward nothing.
 *
 * ## ⚠️ IT USED TO READ ONE PLACE AND CALL EVERY OTHER OUTCOME "I CAN'T SEE YOUR PIXEL"
 *
 * That one place was `integration.metadata.pixel_id` — the pixel a finished BUILD pins.
 * An owner who has never completed a build has no pinned pixel, so an account with three
 * live pixels on it returned null and Blot told them it could not see their pixel. It is
 * the single worst sentence available on this turn and the owner reported it twice.
 *
 * The resolution now has four outcomes and only one of them is blindness. See
 * resolvePixelChoice; the tool reports which, and the copy follows the fact.
 */
async function readPixel({ supabase, userId, integration }) {
  const choice = await resolvePixelChoiceForUser({
    supabase, userId, integration, listPixels: getPixelsForAdAccount,
  }).catch(() => ({ state: PIXEL_STATE.NONE, unreadable: true }));

  if (choice.state !== PIXEL_STATE.READ) return { volumes: null, choice };

  const md = integration.metadata || {};
  const raw = await getPixelVolumes({
    supabase,
    integrationId: integration.id,
    accessToken: integration.access_token,
    pixelId: choice.pixelId,
    metadata: md,
  }).catch(() => null);
  if (!raw) return { volumes: null, choice: { ...choice, unreadable: true } };
  return {
    volumes: standardEventVolumes(eventsFromVolumes(raw), md.pixel_event_map || null, choice.pixelId),
    choice,
  };
}

export function createConsultBusinessModelTool(context) {
  const { supabase, userId, conversationId, conversation, emitSSE } = context;

  const step = (label) => {
    try {
      if (typeof emitSSE === "function") emitSSE({ type: "thinking", step: label });
    } catch {}
  };

  return tool({
    description:
      "Read how this business actually converts, BEFORE you recommend what the campaign should be for. "
      + "Returns what their pixel records in the last 28 days, which objectives they have already run and "
      + "what those cost, and the product's own shape — plus an explicit list of what could NOT be seen. "
      + "Takes no arguments about your read: you have not seen any of this yet, and every factual thing you "
      + "say about their account afterwards must trace to a key this returns. Call it once, at the start of "
      + "the goal turn, then recommend an objective from what comes back. "
      + "It prices NOTHING — no budget, no break-even, no projection. Those are computed FOR an objective.",
    inputSchema: z.object({}),
    execute: async () => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      const meta = conversation?.metadata || {};
      const productId = meta.active_product_id || null;
      if (!productId) {
        return JSON.stringify({
          error: "no_product",
          say: "There is no product in scope yet, so there is nothing to read. Ask which product this campaign is for first.",
        });
      }

      step("Reading how your business converts...");

      const { data: product } = await supabase
        .from("products")
        .select("id, title, product_url, price_cents, product_type")
        .eq("id", productId)
        .eq("user_id", userId)
        .maybeSingle();

      /**
       * ## ⚠️ "NOT CONNECTED" AND "CONNECTED TWICE" ARE OPPOSITE FACTS AND THIS TOLD
       * THE OWNER THE WRONG ONE
       *
       * resolveAdAccount refuses to GUESS between several accounts — correctly, because
       * planning one business's campaign off another's numbers produces a read that is
       * real, specific, and about somebody else. The first version of this treated that
       * refusal as "no Meta account", which I wrote down as a deliberate simplification.
       *
       * It was wrong. Live 2026-09-12, an owner with TWO connected accounts and 45
       * imported campaigns was told "I can't see your Meta account or pixel" in the first
       * message and again in the second — and eight minutes later the same conversation
       * asked which of their two ad accounts to use. A false statement about their own
       * account, twice, on the turn that decides whether they think this thing can look
       * anything up.
       *
       * So the two are now distinguished. Neither one asks the picker here: the account
       * question belongs at the diagnosis, where the answer decides whose NUMBERS get
       * quoted, and front-loading it onto the turn that is supposed to GIVE them
       * something is the interrogation this beat exists to avoid. What changes is that
       * Blot is told the truth about which situation it is in.
       */
      let integration = null;
      let accountsPendingChoice = 0;
      try {
        const resolved = await resolveAdAccount({
          supabase, userId, preferredAdAccountId: context.selectedAdAccountId || null,
        });
        integration = resolved.integration || null;
        if (!integration && resolved.needsChoice) {
          accountsPendingChoice = (resolved.accounts || []).length;
        }
      } catch { /* treated as not connected */ }

      const cache = meta.strategist_cache || {};
      const cacheUpdates = {};

      const [pixelRead, pastAdSets] = await Promise.all([
        readPixel({ supabase, userId, integration }).catch(() => null),
        integration
          /**
           * ⚠️ CACHED UNDER THE SAME SECTION THE DIAGNOSIS READS, which is what stops
           * this being a second bill. Six-hour TTL: the goal beat pays for the four Meta
           * calls once and the diagnosis two rungs later gets the same history free.
           */
          ? loadSection({
            cache, updates: cacheUpdates, section: "past_meta_ad_sets", ttlMs: TTL.past_meta_ad_sets,
            loader: () => loadPastMetaAdSets({
              supabase, userId, adAccountId: integration.ad_account_id, cache, cacheUpdates,
            }),
          }).then((r) => r.data).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (Object.keys(cacheUpdates).length && conversationId) {
        await persistCacheUpdates(supabase, conversationId, userId, cacheUpdates);
      }

      /**
       * ⚠️ THE BUDGET IS ALREADY ON RECORD BY THIS RUNG, AND IT DECIDES THE ANSWER. The
       * money beat comes first now, so the objective can be sized to a number the owner
       * has already named rather than recommended blind and repriced a turn later.
       */
      const strategy = readStrategyWithLegacy(conversation, { productId });
      const dailyBudgetCents = fieldValue(strategy, "budget")?.daily_cents ?? null;

      const evidence = buildConversionEvidence({
        product,
        dailyBudgetCents,
        pixelVolumes: pixelRead?.volumes || null,
        pixelChoice: pixelRead?.choice || null,
        metaConnected: Boolean(integration),
        accountsPendingChoice,
        pastAdSets,
        currency: context.adCurrency || "USD",
      });

      return JSON.stringify({
        ...evidence,
        next:
          "Now recommend ONE objective in chat, in a sentence, grounded in what is above — and name what it "
          + "costs them against the obvious alternative. Then ask them to confirm or name a different one, "
          + "and STOP. Do not price anything. Call set_campaign_goal on the turn they answer. "
          + "⚠️ If blind_to has entries, say plainly what you could not see rather than reasoning around it: "
          + "\"I can't see your pixel, so I'm going on what you sell\" is a better sentence than a confident "
          + "read of an account you never opened. "
          + "⚠️ SIZE THE OBJECTIVE TO THE BUDGET THEY ALREADY NAMED. past_objectives carries their OWN cost "
          + "per result and whether this budget clears Meta's ~50-a-week learning threshold. Say it in the SAME "
          + "message as the recommendation. Recommending an objective and then discovering on the next turn that "
          + "the budget cannot fund it reads as changing your mind about advice they have already agreed to. "
          + "⚠️ If ask_which_pixel is present it is NOT blindness — you found SEVERAL readable pixels. "
          + "Name them with when each last fired, ask which to read from, and still recommend the objective "
          + "from everything else in the same message. Never say you cannot see their pixel when this is set.",
      });
    },
  });
}
