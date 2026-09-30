/**
 * The shape of a campaign strategy as Blot proposes it.
 *
 * Structure only. The prose the owner reads is Blot's, in its own format; this is what
 * the math, the creatives step and the build read, so nothing downstream depends on the
 * model retyping its own plan. Every decision the build makes lives here, so the build
 * can't quietly decide something the owner never saw. Lengths are left open on purpose:
 * a schema that rejects a sentence one word too long loses the whole strategy.
 *
 * Ads are listed one per ad, in order. Their position is their identity (Ad 1 is index
 * 0) and ads sharing an angle label are the same angle executed differently — they carry
 * identical angle, angle_strategy and buyer_reason, and sit together. One ad per concept
 * the owner chose: Blot writes the copy, and everything else on the ad is filled from the
 * records (see adsFromConcepts).
 *
 * Fields are in the order a media buyer decides them, because the model commits in the
 * order it writes: what the research shows, the objective and buyer, what the test has to
 * answer, then the ads, and the window you'll watch it over last.
 */
import { z } from "zod";
import { AWARENESS_STAGES, ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { OBJECTIVES } from "../research/researchRecord";
import { OPTIMIZATION_EVENTS } from "@/lib/ai/agents/strategist/llmPlanGenerator/schema";
import { conceptTagsSchema } from "@/lib/ads/creative/creativeTags";

export const EVIDENCE_SOURCES = Object.freeze(["product", "brand", "page", "account", "economics", "history", "creatives", "owner"]);
export const OFFER_TYPES = Object.freeze(["discount_percent", "discount_fixed", "free_shipping_threshold", "bundle", "guarantee", "lead_magnet", "subscribe_and_save"]);
export const CREATIVE_SOURCES = Object.freeze(["owner_asset", "owner_reference", "generate"]);

export const adSchema = z.object({
  angle: z.string().describe("THE ANGLE: the argument this ad makes, in a few plain words. Ads that share this label are the same angle executed differently, and they sit together in the array."),
  angle_strategy: z.enum(ANGLE_STRATEGIES).describe("THE ANGLE's buyer motivation. Every ad in an angle carries the same one, and no two angles in a set share one."),
  buyer_reason: z.string().describe("THE ANGLE's reason this buyer acts on it. Every ad in the angle carries it word for word."),
  awareness: z.enum(AWARENESS_STAGES).describe("What this ad's reader already knows."),
  hook: z.string().describe("The opening line of the ad, word for word."),
  primary_text: z.string().describe("The ad's primary text as it will run."),
  headline: z.string().describe("The headline under the image."),
  description: z.string().describe("The support line under the headline: a short, concrete reinforcement, never a restatement of the headline. Passed through from the ads step exactly as the owner agreed it."),
  creative_source: z.enum(CREATIVE_SOURCES).describe("owner_asset: a finished ad they shared runs as it is. owner_reference: a new picture is made from an image they shared or a Research ad. generate: a new picture from the product and the angle."),
  asset_id: z.string().nullable().describe("The [asset <id>] of the shared image this ad uses. Null when generated, or when the reference is a Research ad."),
  from_owner: z.boolean().describe("True when the owner wrote this angle, hook or copy earlier in the conversation."),
  // Filled from the records, never written by the model (adCopySchema is what it writes),
  // and absent on strategies recorded before the concepts step existed.
  concept_id: z.string().nullable().optional().describe("The chosen concept this ad runs (1, 2)."),
  reference_use: z.enum(["remake_for_product", "inspiration"]).nullable().optional().describe("For owner_reference: rebuild the reference around the product, or borrow its idea."),
  reference_index: z.number().int().nullable().optional().describe("For owner_reference from a Research ad: which one."),
  picture_direction: z.string().nullable().optional().describe("What the owner said the picture should show, in their words."),
  // What the ad is made of (creativeTags.js), filled from the concept. Stamped on the live ad.
  tags: conceptTagsSchema.nullable().optional(),
});

/**
 * What Blot writes for each ad at the build: the copy, and nothing it could get wrong by
 * retyping. The hook is the concept's, word for word, and the angle, its motivation, the
 * picture and where it comes from are filled from the angle, concept and images records.
 */
export const adCopySchema = z.object({
  concept_id: z.string().describe("The chosen concept this ad runs, by its id in [CONCEPTS] (1, 2, y1). One ad per chosen concept."),
  primary_text: z.string().describe("The ad's primary text as it will run. It opens where the concept's hook leaves off."),
  headline: z.string().describe("The headline under the picture. It names what is being sold."),
  description: z.string().describe("The support line under the headline: a short, concrete reinforcement, never a restatement of the headline."),
});

const placeSchema = z.object({
  name: z.string(),
  region: z.string().nullable().describe("State or region, e.g. GA. Many city names exist in more than one state."),
  country: z.string().nullable().describe("ISO country code. Null means US."),
});

export const strategySchema = z.object({
  findings: z.array(z.object({
    claim: z.string().describe("A finding the strategy rests on, shown to the owner as a bullet under What I found: one sentence of fact with its number, then one on what it means for them. The cost evidence, budget math, ads and settings have their own sections."),
    source: z.enum(EVIDENCE_SOURCES).describe("Which part of the research it comes from, or owner for something they said."),
  })).min(1),
  objective: z.enum(OBJECTIVES),
  objective_why: z.string().describe("Why this objective, from what the research found."),
  optimization_event: OPTIMIZATION_EVENTS.describe("The event Meta optimizes delivery for, one this objective takes. SALES: PURCHASE, INITIATE_CHECKOUT, ADD_TO_CART, VIEW_CONTENT. LEADS: LEAD, COMPLETE_REGISTRATION, SUBSCRIBE (an Instant Form is LEAD). TRAFFIC: LANDING_PAGE_VIEWS, LINK_CLICK. Meta learns fastest on an event it sees about 50 times a week, so weigh what the pixel records and what this budget buys against how close the event sits to the result the campaign is judged on."),
  daily_budget_cents: z.number().int().positive(),
  budget_origin: z.enum(["owner_stated", "blot_recommended"]).describe("owner_stated when they named the number, blot_recommended when you chose it."),
  // ⚠️ NO GOAL FIELDS. The expected cost and the goal are computed in code (planGoal.js) from
  // past campaigns and the benchmark, and written onto the strategy by recordStrategy. When the
  // model set the goal, six systems priced one campaign and none of them agreed.
  buyer: z.object({
    who: z.string().describe("Who they are by situation and what they want, for the angles, hooks and copy. Meta's Advantage+ audience finds the people, so no ages or demographics unless their own past campaigns showed them."),
    does_today: z.string().describe("What they do about the problem now."),
    believes: z.string().describe("A belief that stands between them and buying."),
    friction: z.string().describe("What stops them once they want it."),
    trigger: z.string().describe("The moment the problem bites."),
  }),
  awareness: z.enum(AWARENESS_STAGES).describe("The centre of gravity for the whole set."),
  test_plan: z.object({
    question: z.string().describe("The one thing this test is meant to answer, in plain words."),
    compares: z.enum(["angles", "ads", "nothing"]).describe("What is played against each other: angles (which reason to buy wins), ads (which single ad wins), or nothing (one read of what a result really costs)."),
    /**
     * ⚠️ `judged_on` WAS HERE AND IS GONE (2026-09-21). It let the strategy forecast, before
     * a single impression, whether the winner would be called on results or on click rate
     * first — a decision made from a category benchmark nobody had validated. If the real
     * cost per result came in well under the estimate, the campaign was readable on the
     * actual conversion and the forecast had already pointed Blot at a proxy.
     *
     * It also was not load-bearing: the analyzer never read it. `evaluateAdSet` picks its
     * metric from what actually happened, at read time, every time. So this field only ever
     * described the test to the owner, and what it described could be wrong.
     *
     * A campaign is judged on the conversion it is buying. When there are not enough of
     * them the answer is "not readable yet" — which is a decision that belongs to the data,
     * not to a plan written before the data exists.
     */
  }).describe("Decided before the ads, which are sized to answer it from what this budget can learn."),
  offer: z.object({
    type: z.enum(OFFER_TYPES),
    description: z.string().describe("The offer as the buyer reads it."),
    margin_impact_pct_points: z.number().nullable().describe("Margin points the offer costs. Null when the owner has not confirmed a figure."),
    aov_impact_pct: z.number().nullable().describe("How the offer moves order value, in percent. Null for no change."),
    new_customer_only: z.boolean(),
    applies_to_ad_index: z.number().int().min(0).nullable().describe("Null runs it on every ad. A 0-based index keeps it to the one ad whose angle it is."),
  }).nullable().describe("Null means full price."),
  ads: z.array(adSchema).min(1).max(12),
  structure_why: z.string().describe("Two or three sentences on why this many ads and angles: how they answer the test at this budget, and why not fewer or more."),
  duration_days: z.number().int().min(3).max(90).describe("The window you'll watch and steer this campaign over, such as the next 30 days, so the owner knows what they're signing up for. It has no end date and isn't when calls are made: those come when the data supports them, inside the window or after it. The numbers show how much data it brings in."),
  duration_why: z.string().describe("Why this window for this owner: what it gives them time to see at this budget."),
  /**
   * ⚠️ A LEGAL DECLARATION, DECIDED HERE. It used to be derived at push from the industry
   * plus a follow-up only the old flow asked, so a mortgage offer on a real estate account
   * launched as Housing alone. Research shows what the industry requires and the question
   * that decides the rest; checkStrategy holds the industry's floor.
   */
  special_ad_categories: z.array(z.enum(["HOUSING", "EMPLOYMENT", "FINANCIAL_PRODUCTS_SERVICES", "ISSUES_ELECTIONS_POLITICS"])).describe("Meta's special ad categories this campaign falls under, empty for none. Every category under special_ad_categories in the brand research is required. Add one when the campaign itself makes it apply: HOUSING for property sales, rentals or home loans; EMPLOYMENT for jobs or recruiting; FINANCIAL_PRODUCTS_SERVICES for credit, loans, financing, insurance, banking or investments; ISSUES_ELECTIONS_POLITICS for a political or social issue. The first three fix age at 18-65+, rule out gender, interest and lookalike targeting, and need a radius of at least 15 miles."),
  geo: z.object({
    scope: z.enum(["local", "city", "regional", "national", "international"]).describe("local is a radius around the business address. city needs no address."),
    cities: z.array(placeSchema).describe("For city. Empty otherwise."),
    states: z.array(z.string()).describe("Two-letter US state codes for regional. Empty otherwise."),
    countries: z.array(z.string()).describe("ISO codes for national or international. Empty means US."),
    radius_miles: z.number().min(1).max(50).nullable().describe("For local. Null otherwise."),
  }),
  lead_destination: z.enum(["WEBSITE", "INSTANT_FORM"]).nullable().describe("LEADS only: where leads are captured. Null for other objectives."),
  close_rate_pct: z.number().min(0).max(100).nullable().describe("LEADS only: the share of leads that become customers, as the owner stated it. Null when they have not."),
  lead_value_cents: z.number().int().positive().nullable().describe("LEADS only: what the owner said one lead is worth. Null when they have not."),
  bid_posture: z.enum(["neutral", "aggressive", "profit_protective"]).describe("neutral lets Meta bid. profit_protective caps cost at break-even and only fits an owner who said margins are tight. aggressive trades cost for volume."),
  audience: z.object({
    mode: z.enum(["advantage_plus", "interest_bound"]).describe("What decides who sees the ads. advantage_plus: Meta picks them from the creative, the pixel's record and the conversion goal, and no interests are sent. interest_bound: delivery stays inside the interests named here, because Advantage+ expansion is off on that ad set."),
    interests: z.array(z.string()).max(6).describe("Interest names for interest_bound, empty for advantage_plus. Under Advantage+ Meta treats interests as a starting point it delivers past, so sending them there neither holds delivery to them nor reads as a test of them."),
    reason: z.string().describe("The audience call in one sentence, from this account: what its pixel has recorded, what its past campaigns showed, and what this budget can fund."),
  }),
  /**
   * ⚠️ THE AD SET STRUCTURE IS DECIDED HERE, AND ONLY HERE. It used to be decided nowhere:
   * the build sent no customer list, so the plan builder could never add a retention ad set
   * or exclude past customers, and the pipeline's own model "chose" a structure the
   * campaign could not have. Research shows their lists (META ACCOUNT, customers), and the
   * builder still refuses a second ad set the audience or budget can't carry.
   */
  structure: z.object({
    customer_list_id: z.string().nullable().describe("The id of one of their customer lists under customers in META ACCOUNT, or null to use none. A list you name is excluded from prospecting, so the budget isn't spent on people who already bought, and its lookalike, when it has one, is handed to Meta as a signal. Only a list that is reachable."),
    retention_ad_set: z.boolean().describe("True adds a second ad set aimed at that list's past customers, with its own share of the budget. It earns its place when they buy again and the list is big enough to spend on; it needs customer_list_id."),
    budget_control: z.enum(["cbo", "abo"]).describe("cbo: Meta moves the budget to whichever ad set is working. abo: each ad set keeps its share, so prospecting can't starve retention. With one ad set the two are the same thing."),
    why: z.string().describe("One sentence on this structure, from their lists, how often they buy again, and the budget."),
  }),
  watch_plan: z.array(z.object({
    stretch: z.string().describe("The stretch of time it covers, in plain words: every day, the first few days, the first week, once a winner holds."),
    watch: z.string().describe("What you check in that stretch, as a phrase of twelve words at most: \"Cost per lead against the goal, and click rate by angle\"."),
    triggers: z.array(z.object({
      kind: z.enum(["setup", "delivery", "data"]).describe("setup: the build went wrong, such as an ad rejected or never published, or the pixel or form not recording. delivery: Meta isn't spending the budget the way it should, spending too little or too much. data: what came in says something, such as enough to make a call or a cost running off the goal."),
      condition: z.string().describe("What trips it, with its number, in twelve words at most: \"spend under $35 a day for two days\", \"an ad is rejected\"."),
      action: z.string().describe("What you do, in twelve words at most, starting with I'll and naming the change: \"I'll ask you to approve moving Angle 2's $25 a day to Angle 1\". Every change to the campaign waits for their approval, so say you'll ask for it."),
    })).min(1),
  })).min(1).describe("How you'll run it once live, stretch by stretch, the way a good buyer runs a campaign. Each stretch says what you watch and what would make you act. A trigger that waits on a number of results has to be one this budget reaches inside the window: the pricing section says how many each side gets, so check it before promising a call."),
  opening: z.string().describe("The one or two sentences the strategy opens with: what this campaign is and the one thing it tests."),
  tradeoffs: z.string().describe("What this plan gives up, in one to three plain sentences the other sections don't already say. Empty when there is nothing to add."),
  fix_before_launch: z.array(z.object({
    problem: z.string().describe("One sentence: what is wrong, with its number, such as on their page or pixel."),
    fix: z.string().describe("One sentence: what to change."),
  })).describe("What should be fixed before the campaign spends. Empty when nothing is."),
  still_open: z.array(z.object({
    missing: z.string().describe("What is missing, in a few words."),
    changes: z.string().describe("One sentence: what knowing it would change in the plan."),
    send: z.string().describe("One sentence telling them how to send it to you."),
  })).describe("What they went ahead without that would change the plan. Empty when nothing is."),
  change_summary: z.string().nullable().describe("On a revision: what changed from the last version and why. Null on the first proposal."),
});

/**
 * What Blot writes: the strategy, with only the copy of each ad (adCopySchema). Built key by
 * key rather than omit-and-extend so `ads` keeps its place in the order the model commits
 * to things: after the test it has to answer, before structure_why that argues about it.
 */
/**
 * An idea the owner typed into the picker, written up at the build (owner call 2026-09-29).
 * Only their words exist until now, so Blot writes the angle it argues, the hook set on the
 * picture, and its tags, alongside its copy. Plain required fields, no nullables: see the
 * schema ceiling this tool's input is held to.
 */
export const ownerIdeaSchema = z.object({
  concept_id: z.string().describe("The idea's id in [CONCEPTS] (o1, o2)."),
  angle: z.string().describe("The argument their idea makes, in a few plain words."),
  angle_strategy: z.enum(ANGLE_STRATEGIES).describe("The buyer motivation it works on."),
  awareness: z.enum(AWARENESS_STAGES).describe("What its reader already knows."),
  hook: z.string().describe("The line set large on the picture, true to their idea."),
  tags: conceptTagsSchema,
});

export const strategyInputSchema = z.object(Object.fromEntries(Object.entries(strategySchema.shape).flatMap(([key, value]) => (key === "ads"
  ? [
    [key, z.array(adCopySchema).max(12).describe("One entry per ad in [CONCEPTS] that has no drafted copy, in that order: the copy that runs with its hook. An ad with drafted copy needs no entry, except to replace a line propose_strategy sent back. Empty when every ad is drafted.")],
    ["owner_ideas", z.array(ownerIdeaSchema).max(6).describe("One entry per owner's idea in [CONCEPTS] (the ids starting with o). Empty when there are none.")],
  ]
  : [[key, value]]))));
