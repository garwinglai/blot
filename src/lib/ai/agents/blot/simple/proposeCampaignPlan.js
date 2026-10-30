/**
 * Simplified propose-plan tool — the ONE structured output in the "bring the
 * LLM back" path.
 *
 * The LLM has reasoned freely with the user and grounded its numbers with the
 * math/consult tools. Now it commits: it passes the campaign shape it decided
 * on (product, daily budget, duration, audience) and this tool turns that into a
 * complete plan and persists it, rendering the campaign card the user approves.
 *
 * Division of labor (matches CLAUDE.md "deterministic over AI"):
 *   - The LLM owns the STRATEGY INPUTS: which product, budget, duration,
 *     audience. It earned those during the conversation.
 *   - The production plan assembler owns the PLAN MATH + SHAPE: target CPA, the
 *     optimization-event feasibility clamp, ad-set structure, projected funnel
 *     bands, learning-phase outlook. We package the LLM's inputs into the
 *     working_draft the assembler expects, then run the exact same pipeline the
 *     rest of the app uses (budget cascade → articulation → emit). So the plan
 *     is the real, Meta-push-ready one and renders through the standard brief —
 *     we just drove it from a free conversation instead of the intake cards.
 *   - Product price/margin resolve from the product record inside the assembler,
 *     never from the LLM, so the cents-division class of bug can't reach the plan.
 *
 * This file is the PIPELINE, not a tool. `build_campaign` is the only caller —
 * it runs runCampaignPlanEmit for the brief, then generates the creatives in the
 * same turn. chatStreamUnified lifts { plan_id, plan_data } out of that tool
 * result into a planDocument chunk.
 */

import { z } from "zod";
import { BLOT_TO_META } from "@/lib/ads/business/objectiveMapping";
import { expectedOutcomeFromPin } from "@/lib/ads/campaignFlow/strategy/strategyChoice";
import { emptyWorkingDraft } from "@/lib/ai/agents/strategist/schema";
import { resolveInterestNames } from "@/services/meta/targeting/searchInterests";
import { loadStrategistContext } from "@/lib/ai/agents/strategist/loadContext";
import { bustStrategistCacheForUser } from "@/lib/utils/strategistCache";
import { computeBudgetRecommendation } from "@/lib/ai/agents/strategist/computeBudgetRecommendation";
import { readEconomicsPin, buildEconomicsPin, persistEconomicsPin } from "@/lib/ads/business/economicsPin";
import { articulateProposedPlan } from "@/lib/ai/agents/strategist/proposeAndEmit";
import { fusedEmitPlanDocument } from "@/lib/ai/agents/strategist/sharedHelpers";
import { buildDestinationCheckNote } from "@/lib/ads/plan/checkPlanDestination";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { pixelMappingGate } from "@/lib/ads/pixel/pixelEventMap";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";
import { createDefaultAgent } from "@/services/scheduler/createDefaultAgent";
import { describeWindow } from "@/lib/scheduler/describeSchedule";

/**
 * Fetch the user's Meta access token from any active meta integration row.
 * The token is user-level (shared across a user's ad-account rows), so any row
 * works — we avoid .single()/.maybeSingle() so a multi-account user doesn't
 * error (see the Meta multi-account model). Returns null when not connected;
 * callers fail-open (targeting stays broad). Used only to resolve interest
 * names → real Meta ids at build; never account-scoped.
 */
async function metaAccessTokenForUser(supabase, userId) {
  if (!supabase || !userId) return null;
  const { data } = await supabase
    .from("user_integrations")
    .select("access_token")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("access_token", "is", null)
    .limit(1);
  return data?.[0]?.access_token || null;
}

/**
 * Translate a saved geo-default intent (Brand Kit → Business) into the
 * targeting shape the plan pipeline / normalizeGeo understands. The settings UI
 * stores: local (address with lat/lng + radius), countries, states, nationwide.
 * Local addresses were geocoded client-side by the Places widget at save time,
 * so the coordinates are already on the address — no server geocoding here.
 * Returns null when there's nothing usable to apply (caller leaves geo unset →
 * pipeline defaults to US).
 */
function translateSavedGeoIntent(intent) {
  if (!intent || typeof intent !== "object") return null;
  switch (intent.type) {
    case "local": {
      const a = intent.address || {};
      if (!(Number.isFinite(a.lat) && Number.isFinite(a.lng))) return null;
      const radius = Math.min(50, Math.max(1, Math.round(intent.radius || 25)));
      return {
        type: "custom_locations",
        countries: [],
        regions: [],
        custom_locations: [
          {
            latitude: a.lat,
            longitude: a.lng,
            radius,
            distance_unit: intent.unit === "kilometer" ? "kilometer" : "mile",
          },
        ],
      };
    }
    // Saved city default — the slot that makes an inferred city stick. Once Blot
    // works out (or the owner picks) that this business serves Atlanta, it is
    // written here and every future campaign re-pulls it instead of re-deriving
    // it from prose, or asking again.
    case "cities": {
      const cities = (intent.cities || [])
        .map((c) => (typeof c === "string" ? { name: c } : c))
        .filter((c) => c?.name || c?.key);
      return cities.length
        ? { type: "cities", countries: [], regions: [], cities, custom_locations: [] }
        : null;
    }
    case "countries":
      return Array.isArray(intent.countries) && intent.countries.length
        ? { countries: intent.countries, regions: [], custom_locations: [] }
        : null;
    case "states":
      return Array.isArray(intent.states) && intent.states.length
        ? { type: "states", countries: [], regions: intent.states, custom_locations: [] }
        : null;
    case "nationwide":
      return { countries: [intent.country || "US"], regions: [], custom_locations: [] };
    default:
      return null;
  }
}

/**
 * Build the pipeline geo shape from Blot's per-campaign DECISION. The address
 * for a local radius is resolved server-side from the business profile (passed
 * as `address`, the loadBusinessLocation shape with latitude/longitude) — Blot
 * sends only scope + radius, never coordinates. Radius is clamped to Meta's
 * 1-50 mi bound. State codes pass through as-is (resolved to Meta region keys
 * at push time). Returns { geo, label } for the plan, or null when the decision
 * can't be honored (e.g. local with no geocoded address → caller asks for one).
 */
/**
 * Write an inferred city into the owner's saved region default.
 *
 * ⚠️ NEVER THROWS. This is a convenience that saves the next campaign a piece of
 * reasoning; the campaign being built right now already has its geo and must not
 * fail because a settings write did. Read-modify-write on the campaign_defaults
 * JSONB so sibling keys (schedule, budget) survive untouched.
 */
async function persistCityDefault({ supabase, userId, geo, label }) {
  try {
    const { data } = await supabase
      .from("business_profiles")
      .select("id, campaign_defaults")
      .eq("user_id", userId)
      .maybeSingle();
    if (!data?.id) return;
    const defaults = data.campaign_defaults && typeof data.campaign_defaults === "object"
      ? data.campaign_defaults
      : {};
    if (defaults.geo?.intent) return; // an owner-set default already won
    await supabase
      .from("business_profiles")
      .update({
        campaign_defaults: {
          ...defaults,
          geo: {
            intent: { type: "cities", cities: geo.cities, states: [], label },
            behavior: "use_default",
            source: "blot_inferred",
          },
        },
      })
      .eq("id", data.id);

    // ⚠️ BUST THE CACHE OR THE WRITE IS INVISIBLE FOR AN HOUR. campaign_defaults
    // is served from the strategist context cache under `business_location`, on a
    // 1h TTL — the settings route busts it for exactly this reason and a direct
    // write has to do the same. Without it Blot saves "Atlanta", then spends the
    // next hour unable to see the city it just saved, which is the asking-again
    // behaviour this whole slot exists to stop. Fire-and-forget: a failed bust
    // costs freshness, and must never fail the campaign being built.
    bustStrategistCacheForUser(supabase, userId, ["business_location"]).catch(() => {});
  } catch (err) {
    console.warn("[persistCityDefault] could not save inferred city:", err?.message);
  }
}

function buildGeoFromDecision({ scope, radiusMiles, states, countries, cities, address }) {
  switch (scope) {
    // Blot names the cities it decided to run in; keys are resolved from Meta at
    // review time (resolveCityKeys). This is the local shape that needs NO
    // coordinates, and therefore the one available to a business that has never
    // saved an address — the gap that used to send local services away empty.
    case "city": {
      const list = (cities || [])
        .map((c) => (typeof c === "string" ? { name: c } : c))
        .filter((c) => c?.name)
        .map((c) => ({
          name: String(c.name).trim(),
          region: c.region ? String(c.region).trim() : "",
          country: (c.country || "US").toUpperCase(),
        }));
      if (!list.length) return null;
      return {
        geo: { type: "cities", countries: [], regions: [], cities: list, custom_locations: [] },
        label: list.length <= 3
          ? list.map((c) => c.name).join(", ")
          : `${list.length} cities`,
      };
    }
    case "local": {
      // Accept both address shapes: the card / Places widget carries lat/lng,
      // the business profile carries latitude/longitude. Require a REAL address
      // (a street/city line AND coords) — coords alone can be orphaned leftovers
      // from a removed address, and a local plan must not target those.
      //
      // ⚠️ NO ADDRESS IS NO LONGER A DEAD END. This used to return null and bounce
      // the whole build to the address card, which meant a local business with
      // nothing on file could not get a draft at all — six turns of being asked
      // for an address, no plan, no creative (Lolliday, 2026-08-16). The draft and
      // the ads are now built regardless; only the LAUNCH waits on a location, at
      // the review checkpoint. And it resolves to `unresolved`, never to a state
      // or a country, because guessing wide is how a local budget gets spent on
      // people who can never walk in.
      const line1 = address?.line1 || address?.address_line1;
      const lat = Number(address?.latitude ?? address?.lat);
      const lng = Number(address?.longitude ?? address?.lng);
      if (!(line1 && Number.isFinite(lat) && Number.isFinite(lng))) {
        return {
          geo: {
            type: "unresolved", countries: [], regions: [], cities: [], custom_locations: [],
            needs: "address_or_city",
          },
          label: "Location not set",
        };
      }
      const radius = Math.min(50, Math.max(1, Math.round(radiusMiles || 25)));
      const loc = [address.city, address.region].filter(Boolean).join(", ");
      return {
        geo: {
          type: "custom_locations",
          countries: [],
          regions: [],
          custom_locations: [{ latitude: lat, longitude: lng, radius, distance_unit: "mile" }],
          // Structured address kept beside the radius so the plan-brief Region
          // editor can repopulate the address field without depending on the
          // brand kit. normalizeGeo strips it before push, so Meta never sees it.
          local_address: {
            line1,
            city: address.city || "",
            region: address.region || "",
            postal_code: address.postal_code || "",
            country: address.country || "",
            lat,
            lng,
            place_id: address.place_id || "",
          },
        },
        label: `Within ${radius} mi of ${loc || address.line1 || "your business"}`,
      };
    }
    case "regional": {
      const st = (states || []).map((s) => String(s).toUpperCase().trim()).filter(Boolean);
      if (!st.length) return null;
      return {
        geo: { type: "states", countries: [], regions: st, custom_locations: [] },
        label: st.length <= 3 ? st.join(", ") : `${st.length} states`,
      };
    }
    case "national": {
      const c = (countries?.length ? countries : ["US"]).map((x) => String(x).toUpperCase().trim());
      return {
        geo: { countries: [c[0]], regions: [], custom_locations: [] },
        label: c[0] === "US" ? "United States" : c[0],
      };
    }
    case "international": {
      const c = (countries || []).map((x) => String(x).toUpperCase().trim()).filter(Boolean);
      if (!c.length) return null;
      return {
        geo: { countries: c, regions: [], custom_locations: [] },
        label: c.length <= 3 ? c.join(", ") : `${c.length} countries`,
      };
    }
    default:
      return null;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Zod shape for the campaign-plan inputs. Shared by the propose_plan_document
 * tool and the unified build_campaign tool so both drive the same emit pipeline
 * from the same fields — no drift between the two entry points.
 */
export const campaignPlanInputSchema = z.object({
      product_id: z
        .string()
        .optional()
        .describe("UUID of the product from the [MENTIONS] block or a tool result. Resolves price + margin + landing page."),
      product_name: z
        .string()
        .optional()
        .describe("Fallback product name when no product_id is available."),
      objective: z
        .enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"])
        .default("SALES")
        .describe(
          "The campaign objective to build. SALES / LEADS are the conversion objectives (sized from product economics). TRAFFIC (clicks to a destination), AWARENESS (reach / recall), ENGAGEMENT (post + video interactions) are the upper-funnel objectives — no cost per sale applies. Default to the conversion objective that matches how the business makes money; pass an upper-funnel one when that is genuinely the user's goal or they asked for it.",
        ),
      objective_origin: z
        .enum(["user_stated", "blot_inferred"])
        .default("blot_inferred")
        .describe(
          "'user_stated' = the user explicitly named this objective this conversation (e.g. 'run a traffic campaign') — the strategist then honors it and flags any tradeoff instead of re-picking. 'blot_inferred' = you chose it from context; the strategist keeps the final call and may pick a better fit.",
        ),
      // What a lead is worth. Without one of these a LEADS campaign has no break-even per
      // result, and the brief's scale and pause rules refuse to grade a lead against a sale.
      close_rate_pct: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe("LEADS only. The share of leads that become paying customers, 0-100, as the OWNER stated it. Never your estimate. This is what turns a cost per lead into a cost per customer, and without it the plan cannot say whether a lead price is good or ruinous."),
      lead_value_cents: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("LEADS only. What the owner says ONE lead is worth in cents, when they name a figure directly instead of a close rate. Takes precedence over close_rate_pct."),
      lead_destination: z
        .enum(["WEBSITE", "INSTANT_FORM"])
        .optional()
        .describe(
          "LEADS ONLY. Where leads are captured — WEBSITE (a lead event on the user's landing page; owns the data + retargets, needs a pixel + a real page) or INSTANT_FORM (Meta's native in-ad form; no site needed, higher mobile completion, lead lives in Meta). Pass the destination you SURFACED to the user and they confirmed — Website when they have a specific URL to drive to, Instant Form for list-building / early-access / waitlist where the goal is just to collect contacts. Omit for non-leads objectives or when the user hasn't weighed in (the plan then reasons a default).",
        ),
      daily_budget_cents: z
        .number()
        .int()
        .positive()
        .describe("The daily budget in cents you and the user landed on (e.g. 10000 = $100/day). You grounded this with consult_budget_assessment, whose answer already carries the learning-phase verdict."),
      budget_origin: z
        .enum(["user_stated", "user_deferred", "blot_inferred"])
        .default("blot_inferred")
        .describe(
          "How daily_budget_cents was decided — be honest, the plan won't build on an unconfirmed budget. " +
          "'user_stated' = the user named a specific budget number this conversation. " +
          "'user_deferred' = the user explicitly told you to pick/recommend/proceed (e.g. 'you decide', 'go with your rec', 'build it'). " +
          "'blot_inferred' = you chose a number the user hasn't seen or responded to yet. A bare 'generate/build a plan for X' with no budget discussed is blot_inferred, NOT a deferral.",
        ),
      duration_days: z
        .number()
        .int()
        .min(1)
        .describe(
          "The campaign flight length in days — YOUR strategic decision, not a fixed default. Decide it from how the budget should be spent. " +
          "For a MONTHLY or one-time TOTAL budget, take daily × duration from the consult_budget_assessment budget_allocation option the user confirmed (concentrate at the learning floor for fewer days vs spread over more days, each tagged whether it clears learning). " +
          "For a DAILY budget, pick a test length that gives Meta room to exit learning (~7 days) plus optimized runtime. Decide it deliberately every time — there is no house default.",
        ),
      audience_type: z
        .enum(["cold", "warm"])
        .default("cold")
        .describe("cold = prospecting (Advantage+ Audience). warm = a past-customers list (pass customer_list_id)."),
      customer_list_id: z
        .string()
        .optional()
        .describe("When audience_type is warm: the custom audience id of the past-customers list to target."),
      // Geo — YOUR per-campaign decision (see the GEO rules in buildSimplePrompt).
      // REQUIRED every build: pass geo_scope + its companion field. There is no
      // default — omitting it does NOT quietly ship national, it bounces you back
      // to decide. The address for a local radius is resolved SERVER-SIDE from
      // the business profile, so you never pass coordinates.
      geo_scope: z
        .enum(["local", "city", "regional", "national", "international"])
        .optional()
        .describe(
          "REQUIRED — where THIS campaign's ads run, your decision from business context (industry, product, ships-a-product vs serves-people-in-person). There is no default; you must pass one every build. " +
          "'local' = a radius around the business address (in-person businesses — a salon or clinic must never run nationwide). " +
          "'city' = whole cities or a metro (pass geo_cities). Needs NO address, so this is the right call for an in-person business whose street address you don't have — a studio serving 'metro Atlanta' is a city, not a radius. " +
          "'regional' = specific US states (pass geo_states). " +
          "'national' = the single country they sell in (pass geo_countries with one code, or omit for US). " +
          "'international' = several countries (pass geo_countries). " +
          "For an in-person business with no address on file, prefer 'city' when you know the city from the business profile; use request_business_address only when you need a tight radius and no city will do. Building 'local' without an address no longer blocks — it builds and asks for the location at review.",
        ),
      geo_cities: z
        .array(z.object({
          name: z.string().describe("City name as a person would say it, e.g. 'Atlanta'."),
          region: z.string().optional().describe("State/region it sits in, e.g. 'GA'. Pass it whenever you know it — there is a Portland in two states and a Columbus in several, and the wrong one spends the budget in the wrong place."),
          country: z.string().optional().describe("ISO country code. Defaults to US."),
        }))
        .optional()
        .describe("For geo_scope 'city': the cities this campaign runs in. Resolved to Meta city keys at review time."),
      geo_radius_miles: z
        .number()
        .min(1)
        .max(50)
        .optional()
        .describe(
          "For geo_scope 'local': the radius in miles around the business address — YOUR recommendation from density + budget " +
          "(tighter where dense, roughly 5-10 mi urban, 15-25 suburban, 25-40 rural, but wide enough to reach ~50 conversions/week at their budget). " +
          "The server centers it on the address on file; you never pass coordinates. Defaults to 25 if omitted.",
        ),
      geo_states: z
        .array(z.string())
        .optional()
        .describe("For geo_scope 'regional': two-letter US state codes, e.g. ['CA','NY']. Resolved to Meta region keys at push time."),
      geo_countries: z
        .array(z.string())
        .optional()
        .describe("ISO country codes. One for 'national' (e.g. ['US']), several for 'international' (e.g. ['US','CA','GB'])."),
      // Economics fallbacks — only used when there is no product_id to resolve from.
      aov_cents: z.number().int().min(0).nullish().describe("Only if no product_id: average order value in cents."),
      margin_percent: z.number().min(0).max(100).nullish().describe("Only if no product_id: profit margin percent."),
      // User-stated performance override. Pass ONLY when the user explicitly told
      // you a real cost-per-sale / CPA from their OWN live or past campaigns
      // (e.g. "my CPA is $44"). Their real number beats Blot's estimate, so the
      // plan projects from it instead of category benchmarks. Do NOT pass a number
      // you estimated or that the user merely hoped for — only one they reported as
      // actual. Before passing it, confirm it's real and reasonably current (see
      // the PLANNING block). The plan surfaces a "verify by connecting your
      // campaign" note automatically when you use this.
      stated_cpa_cents: z
        .number()
        .int()
        .positive()
        .nullish()
        .describe("The user's actual cost per sale (CPA) in cents from their own campaigns, e.g. 4400 = $44. Only when they reported a real number."),
      ad_count: z
        .number()
        .int()
        .min(1)
        .describe("How many ads to test — YOUR decision as the media buyer, grounded in recommend_test_size. max_ads_for_signal is the CLEAN-read ceiling (each ad needs ~25 conversions over the flight to declare a statistically clean winner) — treat it as a REFERENCE, not a hard cap. Decide deliberately from THIS budget and cost per sale: a healthy budget supports many variations; a thin budget reads 1 cleanly, but you MAY still run 2+ ads in a single ad set and let Meta allocate across them for a DIRECTIONAL read (which angle it leans toward) — a legitimate call on a small budget, just know it trades the clean per-ad winner read for breadth. Whatever you pass is what the plan builds, and it must be at least the number of angles you're testing (you can't test more angles than ads). Say the count and the tradeoff to the user in your own words. (Angle count itself is finalized later in the creative phase, from this ad count + signal.)"),
      user_creative_count: z
        .number()
        .int()
        .min(0)
        .nullish()
        .describe("How many of the ads will use the user's OWN creatives (assets they shared). The rest are generated in the Creatives step. Exclude assets that don't match the product. 0 or omit if they shared none."),
      campaign_goal: z
        .string()
        .nullish()
        .describe("The user's goal for THIS campaign in their OWN words, when they express one — especially scaling appetite or margin sensitivity (e.g. 'scale this hard, fine paying more per sale to win volume', 'keep every sale profitable, margins are tight', 'just want some initial traffic first'). Pass it VERBATIM when stated: it's how the strategist reasons about the cost-per-sale posture (aggressive vs profit-protective) and honor-but-advise on the objective. Omit when the user gave only a product + budget with no stated intent."),
      bid_posture: z
        .enum(["aggressive", "profit_protective", "neutral"])
        .nullish()
        .describe("The cost-per-sale posture you read from the user's goal, which sets the bid strategy. 'profit_protective' ONLY when the user explicitly said margins are tight or every sale must stay profitable — it makes Blot set a cost cap at break-even (protects against loss, but learns slower). 'aggressive' when they want volume and will pay more per sale. 'neutral' (or omit) is the default and gives automatic bidding, the right call for almost every fresh test — do NOT set profit_protective just because a product exists; require an explicit profit/margin signal. See the BID POSTURE beat in buildSimplePrompt."),
      text_placement: z
        .enum(["blot_decides", "keep_in_slots", "let_meta_place"])
        .nullish()
        .describe("Whether Meta may show one of this campaign's lines in a DIFFERENT slot — the headline shown as the primary text, and back. It never rewrites words; it moves them. 'blot_decides' (or omit) is the default and lets the copy's own shape rule at launch: a primary text longer than the headline slot would be cut off there, so those ads keep their lines put. Choose 'keep_in_slots' when a line landing in the wrong place is a real problem for THIS business — a regulated or claims-heavy vertical where a truncated claim misleads, an owner who wrote the copy themselves and expects it where they put it, or a headline that is a wordmark and reads as nonsense as body copy. Choose 'let_meta_place' when the copy is genuinely interchangeable and more combinations are worth it — short brand lines, an awareness campaign, a business with no compliance exposure. Note the length check still vetoes 'let_meta_place' on any ad whose copy would be cut off. Always send text_placement_reason with a non-default choice."),
      text_placement_reason: z
        .string()
        .nullish()
        .describe("One plain sentence, addressed to the user, for why you chose that text_placement. It is shown on the plan's Text placement row as your reasoning, so name the thing about their business that drove it (e.g. 'Your ads make a financing claim, and a headline cut off mid-claim is the kind of thing Meta rejects.'). Omit for 'blot_decides'."),
      spend_cap_cents: z
        .number()
        .int()
        .min(0)
        .nullish()
        .describe("A HARD lifetime ceiling on total campaign spend, in cents (e.g. 500000 = $5,000 total), ONLY when the user explicitly asked for one AND confirmed the number this conversation. This is money consent — it pauses delivery once hit — so never infer it from the budget or set it as a default. Most campaigns should have NO cap (budget x duration already governs spend, and a cap can throttle learning); omit unless the user named a total ceiling and said yes to it. See the SPEND CEILING beat in buildSimplePrompt."),
      seed_interests: z
        .array(z.string())
        .max(6)
        .nullish()
        .describe("Detailed-targeting interest NAMES (not IDs) to narrow the cold prospecting audience — ONLY when the product is genuinely niche and a cold audience needs a starting signal to find the right people. 2 to 4 plain names like ['Yoga','Pilates']; they resolve to real Meta interests at build. OMIT to keep targeting broad, which is the default and usually the better call (Meta's algorithm finds buyers from the creative + pixel, and narrowing early starves the test). See the AUDIENCE TARGETING beat in buildSimplePrompt."),
      targeting_reason: z
        .string()
        .nullish()
        .describe("One plain sentence on the audience-targeting call you made and why — broad to let Meta's algorithm optimize, or the interests you seeded and the niche that justified them. Renders on the prospecting ad set so the user sees your reasoning instead of a blank label. Pass it whenever you build."),
      // The OFFER — the deal, not the message. The highest-leverage lever and the
      // one that changes the economics. Pass ONLY an offer the user has confirmed
      // this conversation (propose it, they agree, THEN build) — never fabricate a
      // promotion the business didn't authorize. Omit entirely when the campaign
      // runs at full price with no deal. See the OFFER beat in buildSimplePrompt.
      //
      // ⚠️⚠️ AND IT IS CAMPAIGN-WIDE, WHICH IS WHY AN ANGLE MUST NEVER BE PASSED HERE.
      // renderOfferDirective lands this in EVERY ad's copy, correctly — a real
      // promotion applies to every ad. Dogfooded 2026-08-17: the owner wrote "Angle
      // 3: 3 month challenge: if your ads don't earn back your subscription fee, we
      // refund it", it arrived here as a guarantee, and all three ads carried the
      // refund line. Three angles that all say the same thing test nothing, and the
      // owner had asked for a three-way test.
      offer: z
        .object({
          type: z
            .enum([
              "discount_percent",
              "discount_fixed",
              "free_shipping_threshold",
              "bundle",
              "guarantee",
              "lead_magnet",
              "subscribe_and_save",
            ])
            .describe("The kind of deal. discount_percent/discount_fixed = money off; free_shipping_threshold = free shipping over a minimum; bundle = multi-item deal; guarantee = risk reversal (money-back / warranty); lead_magnet = free thing for a signup (leads); subscribe_and_save = recurring discount."),
          description: z
            .string()
            .max(160)
            .describe("The offer in plain buyer-facing language, exactly as it should read in the ad and on the brief — e.g. '20% off your first order', 'Free shipping over $49', '60-day money-back guarantee'. No jargon. ⚠️ By default this text goes into EVERY ad's copy. If the owner named this as one of several ANGLES to test, pin it to that one ad with applies_to_ad_index — repeating it across the set erases the difference they asked you to measure."),
          margin_impact_pct_points: z
            .number()
            .nullish()
            .describe("How many PERCENTAGE POINTS the offer removes from margin, your grounded estimate (the ECONOMICS guardrail recomputes break-even from this). For a percent discount this is roughly the discount itself (20% off ≈ 20 points off a full-price sale). For a fixed discount, points = amount / AOV × 100. For free shipping, points = shipping cost / AOV × 100. A guarantee ≈ refund cost × return rate. A lead magnet on a non-purchase step often 0. Null = no margin hit. Confirm the number with the user when it's material."),
          aov_impact_pct: z
            .number()
            .nullish()
            .describe("How the offer changes AVERAGE ORDER VALUE, as a percent (a bundle or a free-shipping threshold nudges basket size UP → positive; most discounts leave AOV flat → null). Null = no AOV change."),
          new_customer_only: z
            .boolean()
            .default(false)
            .describe("True when the deal is for new/first-time customers only (a trial offer). Renders on the brief so the audience read stays honest."),
          applies_to_ad_index: z
            .number()
            .int()
            .nullish()
            .describe("WHICH AD carries this deal. Null (the default) = campaign-wide: every ad's copy closes on it, which is right for a real promotion. A number = ONLY that ad (0-based, so Ad 3 is 2), which is right when the deal is also one of the ANGLES being tested — the other ads then argue their own case and the test still measures something. Set this the moment the owner says the offer belongs to one ad."),
        })
        .nullish()
        .describe("The promotional offer for this campaign, user-confirmed. Its margin/AOV impact recomputes break-even so an offer that goes underwater surfaces on the brief. Omit when there is no deal."),
});

/**
 * Run the full campaign-plan emit from decided inputs: budget gate → package
 * working_draft → load context → budget cascade → articulate → emit. Returns
 * the tool JSON string exactly as the tool does (a { plan_id, plan_data, ... }
 * payload on success, or an { error, ... } payload on any bail). Extracted so
 * both propose_plan_document and build_campaign drive the identical pipeline.
 */
export async function runCampaignPlanEmit({ args, context, decidedChoice = null }) {
  // `timeZone` is the browser's IANA zone, threaded from the chat stream. It is the ONLY
  // moment we can know where the owner is — nothing on the account stores it — and the
  // morning agent created below keeps time by it.
  const { supabase, userId, conversationId, conversation, brandKit, businessProfile, mentionScope, emitSSE, timeZone = null } = context;
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation context to attach the plan to." });

      /**
       * ⚠️ THE MAPPING GATE, ENFORCED HERE RATHER THAN ASKED FOR IN THE PROMPT.
       * Blot is told to point the user back to the card, and it mostly does —
       * "mostly" is the problem. A budget sized on industry averages while the
       * owner never knew a question was asked is the same silent-default failure
       * the whole pixel effort exists to end. An explicit "Skip mapping" passes;
       * only never-answered blocks, and it fails open on anything unknown.
       */
      {
        // The account this plan is built on, the same one loadStrategistContext reads.
        // "Any row with a pixel" gated the build on another business's pixel.
        const { data: metaRows } = await rowsForUser(supabase, userId, "ad_account_id, metadata");
        const metaMeta = accountRowFor(metaRows, conversation?.metadata?.selected_ad_account_id)?.metadata || null;
        const blocked = pixelMappingGate({ objective: args.objective, metadata: metaMeta });
        if (blocked) return JSON.stringify({ error: blocked.message, code: blocked.code });
      }

      // Upper-funnel objectives have no conversion value, so no break-even /
      // learning-floor math applies — the economics gates below relax for them.
      const isUpperFunnel = ["TRAFFIC", "AWARENESS", "ENGAGEMENT"].includes(args.objective);

      // ── Live build progress ──────────────────────────────────────────────
      // The plan build is ONE opaque tool step that runs several seconds of work
      // (the funnel/Tavily grounding alone is 5-15s cold). Without progress the
      // user stares at a single frozen phrase. Emit the client's pipeline
      // checklist (pipeline_plan SSE, rendered by PipelineProgress) and re-emit as
      // each phase lands. The budget cascade + strategy articulation run
      // CONCURRENTLY (see below), so they're one "Building your strategy" phase;
      // assembly/persist is the second. Guarded: non-chat callers omit emitSSE.
      //
      // A third row, "Checking your landing page", is APPENDED at the moment that check really
      // begins — never predicted here. Two reasons it can't be decided upfront: the strategist
      // may resolve a different objective than the one that came in (resolvePlanObjective,
      // honor-but-advise), and the check also bails when the plan turns out to have no URL at
      // all. Predicting it would put up a row for work Blot then skipped. Worth showing when it
      // does run: a page that comes back clean leaves no mark on the brief, so this row is the
      // only way the owner ever learns Blot opened their page.
      // ⚠️ NOT "Building your strategy" ANY MORE. The strategy is written before this runs
      // now (propose_strategy, same turn), and its own checklist just finished naming every
      // section of it. A row claiming to build it again reads as the turn going backwards.
      const progressSteps = ["Working out the campaign settings", "Assembling your plan"];
      const assembleIdx = 1;
      const emitProgress = (activeIdx) => {
        if (typeof emitSSE !== "function") return;
        emitSSE({
          type: "pipeline_plan",
          steps: progressSteps.map((label, i) => ({
            label,
            status: i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
          })),
        });
      };

      // BUDGET GATE — never build on a budget the user hasn't chosen. Budget is
      // a human-in-the-loop decision: the user either names a number or
      // explicitly defers ("you pick"). A budget Blot inferred on its own — e.g.
      // a bare "generate a plan for X" with no budget discussed — must NOT go
      // straight to a built plan. Bounce so Blot presents the recommended range
      // and asks first. This is the deterministic backstop to the prompt's
      // "ASK and WAIT" rule (prose alone let it skip the budget conversation).
      if (args.budget_origin === "blot_inferred") {
        return JSON.stringify({
          error: "budget_not_confirmed",
          say_to_user: isUpperFunnel
            ? "Before I build, I need a budget from you. This is an upper-funnel objective, so there's no cost per sale to size it from — in one reply, name the daily budget you'd run for this goal and ask them to confirm it or give their own. Build only after they answer — or if they tell you to pick, call this again with budget_origin 'user_deferred'."
            : "Before I build, I need a budget from you. Call consult_budget_assessment, then in one reply: name the single daily budget you'd run (the expected-cost end of the recommended range), show the full range so they see the ceiling, and ask them to confirm that number or give their own. Build only after they answer — or if they tell you to pick, call this again with budget_origin 'user_deferred'.",
        });
      }

      // Resolve the product the same way save_product_details does: the LLM
      // often calls this after a bare "yes" / "build it" without re-passing
      // product_id, so fall back to the product in focus this conversation
      // (mentionScope.activeProductId). Without this, a fully-priced product
      // resolved to no product → economics came back null → missing_economics
      // even though price/margin/AOV were saved on the row.
      const resolvedProductId =
        args.product_id && UUID_RE.test(args.product_id)
          ? args.product_id
          : mentionScope?.activeProductId || null;

      // ── Package the decided inputs into the working_draft the assembler reads ──
      const wd = emptyWorkingDraft();
      const objectiveMeta = BLOT_TO_META[args.objective] || "OUTCOME_SALES";
      wd.user_inputs.objective_choice = objectiveMeta;
      // The honor-but-advise wire: the adaptive strategist honors an EXPLICIT
      // user ask (statedIntent.objective) and advises on tradeoffs instead of
      // re-picking. Only set on user_stated — a Blot-inferred objective leaves
      // the strategist free to choose the best fit from business signals.
      if (args.objective_origin === "user_stated") {
        wd.user_inputs.objective_preference = objectiveMeta;
      }
      // Lead destination — the surfaced, user-confirmed WEBSITE vs INSTANT_FORM
      // call. buildAdaptiveStrategistInput reads this as conversion_location_choice
      // and honors it over its deterministic pixel/landing-page default. LEADS only.
      if (objectiveMeta === "OUTCOME_LEADS" && args.lead_destination) {
        wd.user_inputs.conversion_location_choice = args.lead_destination;
      }
      // What a lead is worth, as the owner stated it. The brief grades cost per lead against it.
      if (objectiveMeta === "OUTCOME_LEADS") {
        if (args.close_rate_pct > 0) wd.user_inputs.close_rate_pct = args.close_rate_pct;
        if (args.lead_value_cents > 0) wd.user_inputs.lead_value_cents = args.lead_value_cents;
      }
      wd.user_inputs.product_id_choice = resolvedProductId;
      wd.user_inputs.budget_intent = {
        amount_cents: args.daily_budget_cents,
        period: "daily",
        duration_days: args.duration_days,
        confirmed_at: new Date().toISOString(),
      };
      wd.user_inputs.schedule_intent = { duration_days: args.duration_days };
      wd.user_inputs.customer_list_choice =
        args.audience_type === "warm" && args.customer_list_id ? args.customer_list_id : "cold_prospecting";
      // Economics overrides only when there's no product row to resolve from.
      if (!resolvedProductId) {
        if (args.aov_cents != null) wd.user_inputs.aov_override_cents = args.aov_cents;
        if (args.margin_percent != null) wd.user_inputs.margin_override_pct = args.margin_percent;
      }
      // User-stated CPA → top-priority projection layer in the budget cascade.
      // Their real number beats every estimate. The cascade attaches a
      // "user_stated" source so the brief labels it and surfaces a verify note.
      if (args.stated_cpa_cents != null && args.stated_cpa_cents > 0) {
        wd.user_inputs.stated_performance = {
          cpa_cents: args.stated_cpa_cents,
          source: "user_stated",
          stated_at: new Date().toISOString(),
        };
      }
      // Creative test sizing. ad_count is the media buyer's DECISION (the number
      // Blot told the user), grounded in recommend_test_size — the single source
      // of truth. It flows to buildSalesPlan (via agreed_ad_count → builderInput)
      // which HONORS it, bounded only by readability, and surfaces any clamp on
      // the brief. The angle count is still decided later in the creative phase
      // from this ad count + signal. user_creative_count = how many of those ads
      // use the user's own creatives (the rest get generated in the Creatives step).
      if (args.ad_count != null && args.ad_count > 0) {
        wd.user_inputs.agreed_ad_count = args.ad_count;
      }
      if (args.user_creative_count != null && args.user_creative_count >= 0) {
        wd.user_inputs.user_creative_count = args.user_creative_count;
      }
      // Authoritative count of ads the user PROVIDED a creative for (drop-in /
      // like-this / seed), derived from asset_mapping by build_campaign — the
      // ground-truth floor the readability ceiling must not clamp away. Absent on
      // the plan-only path (no creatives), where it stays 0 = no floor.
      if (args.provided_creative_count != null && args.provided_creative_count > 0) {
        wd.user_inputs.provided_creative_count = args.provided_creative_count;
      }
      // The user's stated goal/framing → statedIntent.goal for the strategist,
      // so it reasons about the cost-per-sale posture (aggressive vs profit-
      // protective) and honor-but-advise from what the user actually asked for.
      // Without this the strategist never sees the framing and the posture stays
      // balanced no matter what the user said.
      if (args.campaign_goal) wd.user_inputs.campaign_goal = args.campaign_goal;
      // Structured cost-per-sale posture → bid strategy. Only a non-neutral,
      // explicit posture changes the bid (profit_protective → cost cap at
      // break-even in the bidStrategy playbook); neutral/omitted stays automatic.
      if (args.bid_posture && args.bid_posture !== "neutral") {
        wd.user_inputs.bid_posture = args.bid_posture;
      }

      // Blot's per-campaign call on Meta's "Optimize text per person". Only a
      // non-default choice travels: 'blot_decides' is the absence of an opinion,
      // and writing it would look like a ruling to everything downstream.
      if (args.text_placement && args.text_placement !== "blot_decides") {
        wd.user_inputs.text_placement = {
          setting: args.text_placement === "let_meta_place",
          decided_by: "blot",
          reason: args.text_placement_reason || null,
        };
      }

      // A user-confirmed HARD spend ceiling → user_inputs.spend_cap_cents, which
      // llmPlanToPlanData writes onto plan_data.spend_cap_cents and push sends to
      // Meta as the campaign spend_cap. Only present when the user consented to a
      // total cap (the schema/prompt gate it); omit = no cap, the default.
      if (args.spend_cap_cents != null && args.spend_cap_cents > 0) {
        wd.user_inputs.spend_cap_cents = args.spend_cap_cents;
      }

      // Blot's audience-targeting call. seed_interests arrive as plain NAMES (the
      // LLM can't know Meta's opaque interest ids), so resolve them to {id,name}
      // against the live taxonomy — llmPlanToPlanData applies them to the
      // prospecting ad set and push sends them. Fail-open: no token or nothing
      // resolves → the audience stays broad (the default). The rationale renders
      // on the ad set either way, so the user sees the call, not a blank.
      if (Array.isArray(args.seed_interests) && args.seed_interests.length) {
        try {
          const token = await metaAccessTokenForUser(supabase, userId);
          if (token) {
            const resolved = await resolveInterestNames(token, args.seed_interests);
            if (resolved.length) wd.user_inputs.seed_interests = resolved;
          }
        } catch {}
      }
      if (args.targeting_reason) wd.user_inputs.targeting_reason = args.targeting_reason.trim();

      // The confirmed OFFER (the deal) → user_inputs.offer. Its margin/AOV impact
      // is folded into the economics at BOTH resolution points (the budget cascade
      // in computeBudgetRecommendation and the brief's hypothesis in
      // composePrefilled) via applyOfferToEconomics, so break-even reflects the
      // deal everywhere. Persists onto plan_data.offer as a strategic lever.
      if (args.offer && args.offer.type) wd.user_inputs.offer = args.offer;

      // ── Load business context (products, economics, meta, benchmarks) ──
      let contextSnapshot = null;
      try {
        const ctxResult = await loadStrategistContext({
          supabase,
          userId,
          conversationId,
          conversation,
          brandKit,
          businessProfile,
          mode: "plan",
          objective: args.objective || "SALES",
          chosenProductIdHint: resolvedProductId,
        });
        contextSnapshot = ctxResult?.context_snapshot || null;
      } catch (err) {
        return JSON.stringify({ error: `Could not load business context: ${err.message}` });
      }
      if (!contextSnapshot) {
        return JSON.stringify({ error: "Could not load business context to build the plan." });
      }
      wd.context_snapshot = contextSnapshot;

      // Geo — Blot's per-campaign DECISION drives targeting. The address for a
      // local radius is resolved server-side from the business profile (Blot
      // passes scope + radius, never coordinates). When Blot didn't decide this
      // turn (geo_scope omitted, or 'local' with no geocoded address on file),
      // fall back to the user's saved region default (legacy Brand Kit setting);
      // unset → geo_intent null → pipeline defaults to US. The label is the
      // human string for the brief ("Within 25 mi of Berkeley, CA") — the
      // normalized geo carries only lat/lng/codes (see geo_summary in
      // llmPlanToPlanData). [Phase 4: local w/o address → request_business_address.]
      // Prefer the campaign-scoped address the user just confirmed on the address
      // card (persisted to the conversation by the chat-stream route) over the
      // durable Brand Kit address — this is what powers a one-off local radius
      // that the user chose NOT to save as their default.
      const localAddress =
        conversation?.metadata?.campaign_geo_address || contextSnapshot?.business?.address || null;

      // GEO IS A REQUIRED DECISION — never silently default to national. Brand Kit
      // no longer stores a saved region, so an omitted scope would decay to a
      // silent US default: the exact landmine (a local business torching budget on
      // people who can't buy) this guards. Bounce Blot to decide, mirroring the
      // budget_origin gate. Returns here are PRE-persist, so no orphan draft.
      if (!args.geo_scope) {
        return JSON.stringify({
          error: "geo_not_decided",
          say_to_user:
            "Before I build, decide where these ads run — judge ONLINE vs LOCAL from the business (ships a product vs serves people in person). For a local business with no address on file, call request_business_address first, then build with geo_scope 'local' + a radius; otherwise pass geo_scope 'national' (or 'regional'/'international').",
        });
      }

      const decidedGeo = args.geo_scope
        ? buildGeoFromDecision({
            scope: args.geo_scope,
            radiusMiles: args.geo_radius_miles,
            states: args.geo_states,
            countries: args.geo_countries,
            cities: args.geo_cities,
            address: localAddress,
          })
        : null;

      // Scope decided but its COMPANION FIELD is missing → bounce rather than
      // silently shipping national US.
      //
      // ⚠️ 'local' NO LONGER REACHES HERE. It always resolves — to a radius when
      // there's an address, to `unresolved` when there isn't — because blocking
      // the draft on a missing address produced runs that asked six times and
      // built nothing. A missing LOCATION is now a review-time blocker; a missing
      // ARGUMENT is still a bounce, because that one Blot can fix by itself.
      if (!decidedGeo) {
        return JSON.stringify({
          error: "geo_incomplete",
          say_to_user:
            "That geo choice is missing its detail — pass geo_cities for 'city', geo_states for 'regional', "
            + "or geo_countries for 'international', then build.",
        });
      }
      // Declared OUTSIDE the branch — the geo-trace summary log at the end reads
      // it on every path. Declaring it inside the else made any geo_scope-decided
      // plan throw ReferenceError AFTER persist (the orphan-draft root cause,
      // caught live by the post-persist diagnostic on 2026-07-07).
      const savedGeoIntent = contextSnapshot?.business?.campaign_defaults?.geo?.intent || null;
      // No geo_label persisted — the brief's Region row derives its label from the
      // targeting at read time (formatGeoSummary), so we only set geo_intent.
      if (decidedGeo) {
        wd.user_inputs.geo_intent = decidedGeo.geo;
        // ⚠️ REMEMBER A CITY ONCE IT IS KNOWN. Blot derives "Atlanta" from prose
        // in the business profile, which is work it should do once, not on every
        // campaign forever — and re-deriving it is how it ends up asking again.
        // Saved to the SAME slot the Region picker writes (campaign_defaults.geo),
        // so an owner's later edit and Blot's inference are the same setting.
        //
        // Only fills an EMPTY slot: a default the owner chose themselves is never
        // overwritten by an inference, no matter how confident.
        if (decidedGeo.geo?.type === "cities" && !savedGeoIntent) {
          await persistCityDefault({ supabase, userId, geo: decidedGeo.geo, label: decidedGeo.label });
        }
      } else {
        const savedGeo = translateSavedGeoIntent(savedGeoIntent);
        if (savedGeo) {
          wd.user_inputs.geo_intent = savedGeo;
        }
      }

      // ── Budget recommendation cascade (same engine the chat budget tool uses) ──
      // Conversion objectives ONLY. The cascade is entirely cost-per-sale math
      // (break-even, target CPA, projected purchases) — running it for an
      // upper-funnel objective would compute sale numbers that have no meaning
      // for a click/reach campaign AND would leak into plan_data via the
      // budget_recommendation → llmPlanToPlanData fallback (grading reach against
      // a phantom sale bar). Upper-funnel grounds its own cost-per-result in the
      // strategist instead; the user's confirmed budget (the budget_origin gate
      // above) is the number, no cascade required.
      // Read the conversation's committed projection (pinned by whichever
      // surface computed economics first — usually the chat budget advisor).
      // When present, computeBudgetRecommendation adopts it (Layer P) so the
      // plan echoes the exact cost-per-sale the user already saw in chat.
      const pinnedProjection = !isUpperFunnel
        ? readEconomicsPin(conversation, { productId: resolvedProductId, objective: args.objective })
        : null;

      // A strategy already decided with the owner (build_campaign) is built as decided: its
      // choice, and the cost propose_strategy priced, which it pinned. See strategyChoice.js.
      const decided = decidedChoice
        ? { choice: decidedChoice, expectedOutcome: expectedOutcomeFromPin(pinnedProjection) }
        : null;

      // Signal the concurrent build phase now that every gate has passed.
      emitProgress(0);

      // Perf timing (dogfood-only, BLOT_DOGFOOD_LOGS=1). Each phase logs its own
      // duration from this shared origin, so the WALL time below should track the
      // SLOWER phase — not the sum — which is the proof the two actually overlap.
      const perfStart = Date.now();
      const perfTap = (label) => (v) => {
        dogfoodLog(`[perf] ${label} ${Date.now() - perfStart}ms`);
        return v;
      };

      // ── Budget cascade + strategy articulation, run CONCURRENTLY ──────────
      // These were sequential, but on the default adaptive path they're
      // independent: buildAdaptiveStrategistInput reads user_inputs (not the
      // cascade output), and computeBudgetRecommendation is read-only on the
      // draft — so a shared read of `wd` is safe. Both are multi-second (the
      // cascade's Tavily grounding is 5-15s cold; articulation runs generateChoice
      // + a funnel projection), so overlapping them removes the smaller from the
      // critical path. The cascade Promise is threaded INTO articulation, where
      // only the rare deterministic fallback awaits it (the adaptive path ignores
      // it). Upper-funnel has no cost-per-sale cascade — budgetRec stays null and
      // articulation runs alone.
      let budgetRec = null;
      let articulated;
      if (!isUpperFunnel) {
        // Never rejects: a failed cascade resolves to null (mirroring the old
        // try/catch) so the articulation Promise reading it can't be poisoned.
        const budgetRecPromise = computeBudgetRecommendation({
          workingDraft: wd,
          contextSnapshot,
          cache: conversation?.metadata?.strategist_cache || {},
          cacheUpdates: {},
          supabase,
          userId,
          pinnedProjection,
        })
          .then(perfTap("budget cascade"))
          .catch(() => {
            dogfoodLog(`[perf] budget cascade FAILED ${Date.now() - perfStart}ms`);
            return null;
          });
        let articulationError = null;
        const articulationPromise = articulateProposedPlan({
          workingDraft: wd,
          contextSnapshot,
          budgetRec: budgetRecPromise,
          decided,
        })
          .then(perfTap("strategy articulation"))
          .catch((err) => {
            articulationError = err;
            dogfoodLog(`[perf] strategy articulation FAILED ${Date.now() - perfStart}ms`);
            return null;
          });
        [budgetRec, articulated] = await Promise.all([budgetRecPromise, articulationPromise]);
        dogfoodLog(`[perf] cascade+articulation WALL ${Date.now() - perfStart}ms (concurrent)`);

        // Error precedence matches the old sequential order: a missing/failed
        // budget bounces FIRST (the articulation result, if any, is discarded).
        if (!budgetRec) {
          // The budget cascade gates on price + margin (AOV falls back to price).
          // Figure out what's ACTUALLY missing on the resolved product so Blot asks
          // only for that — and never tells the user to re-share numbers the row
          // already has. If the economics are present, the failure is something
          // else (benchmarks/projection), not missing data.
          const prod = (contextSnapshot?.business?.products || []).find(
            (p) => p.id === resolvedProductId || p.shopify_product_id === resolvedProductId,
          );
          const missing = [];
          if (!resolvedProductId || !prod) {
            missing.push("which product this campaign is for");
          } else {
            if (!(prod.price_cents > 0)) missing.push("price");
            if (!(prod.margin_pct > 0)) missing.push("profit margin");
          }
          if (missing.length) {
            const detail = missing.join(" and ");
            return JSON.stringify({
              error: "missing_economics",
              missing_fields: missing,
              resolved_product_id: resolvedProductId,
              say_to_user: `I need ${detail} before I can size the plan. Share that and I'll save it and build.`,
            });
          }
          // Economics are present — don't ask the user for numbers they already
          // gave. This was a sizing/projection hiccup.
          return JSON.stringify({
            error: "could_not_size",
            say_to_user:
              "I have the product economics but couldn't size the plan just then — give me a moment and ask me to build again.",
          });
        }
        if (articulationError) {
          return JSON.stringify({ error: `Plan articulation failed: ${articulationError.message}` });
        }
      } else {
        try {
          articulated = await articulateProposedPlan({ workingDraft: wd, contextSnapshot, budgetRec: null, decided });
        } catch (err) {
          return JSON.stringify({ error: `Plan articulation failed: ${err.message}` });
        }
        dogfoodLog(`[perf] strategy articulation ${Date.now() - perfStart}ms (upper-funnel, no cascade)`);
      }

      if (!articulated?.ok || !articulated.workingDraft?.blot_decisions?.proposed_plan) {
        // ⚠️ THE REAL REASON, NOT A GUESS (dogfood 2026-10-29). Told only "couldn't articulate a
        // plan", Blot told the owner the Meta account had to be connected; the build had failed on a
        // local radius with no address on file.
        const why = String(articulated?.reason || "").replace(/^build_failed:\s*/, "");
        return JSON.stringify(why
          ? { error: "plan_not_built", reason: why, say_to_user: `Nothing was built. Tell the owner the reason plainly and what fixes it: ${why}` }
          : { error: "Couldn't articulate a plan from those inputs. Try restating the budget and product." });
      }

      // The cascade ran concurrently, so the articulated draft doesn't yet carry
      // the budget_recommendation that downstream plan_data (llmPlanToPlanData)
      // reads off blot_decisions. Stamp it on now — this restores the exact draft
      // the old sequential order produced (wd was mutated before articulation
      // spread it). The adaptive path never read it, so this is order-safe.
      if (budgetRec) {
        articulated.workingDraft.blot_decisions = {
          ...(articulated.workingDraft.blot_decisions || {}),
          budget_recommendation: budgetRec,
        };
      }

      // Pin the projection if nothing was pinned yet (plan built before any
      // chat budget advice). Later surfaces then mirror THIS number. Skip when
      // a pin already drove the number (Layer P) — re-pinning the same value is
      // a wasted write. Fire-and-forget: a failed pin just means a recompute.
      if (budgetRec?.projected_cpa_cents > 0 && !pinnedProjection && resolvedProductId) {
        await persistEconomicsPin({
          supabase,
          conversationId,
          userId,
          pin: buildEconomicsPin({
            productId: resolvedProductId,
            objective: args.objective,
            objectiveOrigin: args.objective_origin,
            projectedCpaCents: budgetRec.projected_cpa_cents,
            projectedRangeCents: budgetRec.projected_cpa_range_cents,
            projectedSource: budgetRec.projected_source,
            projectedConfidence: budgetRec.projected_confidence,
            engine: "plan",
            pinnedAtIso: new Date().toISOString(),
          }),
        });
      }

      // ── Emit: composes plan_data, persists campaign + plan, returns the card ──
      emitProgress(assembleIdx);
      const emitStart = Date.now();
      const fused = await fusedEmitPlanDocument({
        supabase,
        userId,
        conversationId,
        brandKit,
        businessProfile,
        workingDraft: articulated.workingDraft,
        contextSnapshot,
        // Fires from deep inside the emit once the check commits to a URL — the one honest
        // signal that the work began. The row is added here rather than up front, so if the
        // check never runs the owner is never shown a step Blot didn't do.
        onDestinationCheckStart: () => {
          progressSteps.push("Checking your landing page");
          emitProgress(progressSteps.length - 1);
        },
      });
      if (!fused.planDocument) {
        return JSON.stringify({ error: fused.error || "Plan emit failed." });
      }
      dogfoodLog(
        `[perf] fusedEmit (compose+persist) ${Date.now() - emitStart}ms | plan build total ${Date.now() - perfStart}ms`,
      );
      // All stages landed — mark the checklist complete (runBlot clears it when
      // it streams the plan card so it never lingers past the reveal).
      emitProgress(progressSteps.length);

      // The plan is now PERSISTED. From here on nothing best-effort (the readable
      // log below) may throw and discard the plan_id. A throw past this point used
      // to propagate out of runCampaignPlanEmit → build_campaign (which awaits it
      // outside any try), returning a tool error to the model AFTER the row was
      // saved. The model then retried build_campaign, hit the draft-exists guard,
      // and the user got an ORPHAN plan with no creatives + no View Plan button.
      // Build the return value first so a saved plan is always returned.
      // What Blot saw on the destination page, as a line for the reply. The plan data alone
      // never made it speak: a clean page leaves no decision_note, so the model had nothing to
      // notice and the owner never learned their page had been opened.
      const landingPageNote = buildDestinationCheckNote(fused.planDocument.plan_data);

      /**
       * The morning agent, made with the plan rather than left for the owner to discover.
       *
       * ⚠️ AFTER THE PLAN IS SAVED AND AWAITED, NOT BEFORE AND NOT DETACHED. Before, and a
       * scheduler failure would cost the plan; detached, and Vercel freezes the function on
       * return and the insert dies (the same class of bug as the scheduler's own sweep, which
       * is documented as drain-not-fan-out for exactly this reason). `createDefaultAgent`
       * swallows its own failures, so awaiting it cannot throw past this point.
       *
       * It lands PAUSED — the campaign is still `planning` — and go-live resumes it. Blot tells
       * the owner it exists, so `auto_agent` rides in the tool result below.
       */
      const agent = await createDefaultAgent({
        supabase,
        userId,
        campaignEntityId: fused.planDocument.campaign_entity_id,
        timezone: timeZone,
      });
      if (!agent.created && agent.reason !== "already_exists") {
        dogfoodLog(`[scheduler] default agent not created: ${agent.reason}`);
      }

      const result = JSON.stringify({
        plan_id: fused.planDocument.plan_id,
        plan_data: fused.planDocument.plan_data,
        campaign_entity_id: fused.planDocument.campaign_entity_id,
        campaign_name: fused.planDocument.campaign_name,
        ...(landingPageNote && { landing_page_note: landingPageNote }),
        // ⚠️ ONLY WHEN ONE WAS ACTUALLY MADE. The reply instruction is keyed off this field, so
        // sending it on a failed insert would have Blot promise a daily report nobody scheduled.
        ...(agent.created && {
          auto_agent: {
            cadence: agent.schedule.cadence,
            timezone: agent.schedule.timezone,
            starts_when: "the campaign goes live",
            /**
             * ⚠️ THE WINDOW, PRE-WORDED, AND DELIBERATELY NOT THE RAW HOUR. `hour` is the
             * deadline and the run starts two hours before it, so a model handed "8" would say
             * "8:00am" while the plan footer and the agent modal both say "between 6:00 and
             * 8:00 AM" — three surfaces, two stories. Handing over the same phrase every
             * surface renders, from the same helper, is what keeps them in step.
             */
            arrives: describeWindow(agent.schedule),
          },
        }),
        // Surfaced an already-existing draft (duplicate build) — build_campaign
        // uses this to skip re-seeding/re-kicking a build over the live cohort.
        ...(fused.planDocument.already_existed && { already_existed: true }),
      });

      return result;
}
