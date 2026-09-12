/**
 * Simplified Blot system prompt — the "bring the LLM back" spike.
 *
 * ONE prompt. No phase blocks, no [NEXT TOPIC], no [PENDING INTAKE CARD], no
 * gap-classifier output, no [ACTIVE PLAN] checklist. Just Blot's voice + the
 * user's real business context + whatever they @-mentioned + (if open) the
 * campaign they're looking at.
 *
 * Reuses the shared voice/behavior/format blocks (those are good and are the
 * single source of truth for HOW Blot talks). [PLANNING] and [THE BUILD] add the
 * campaign work on top: the LLM plans in conversation, grounds every number with
 * the math/consult tools, and calls build_campaign once the user says yes. There
 * is no button handshake and no phase machine anywhere in this path.
 */

import {
  BLOT_VOICE,
  BLOT_TOOL_POLICY,
  BLOT_BEHAVIOR,
  BLOT_FORMAT,
  buildTodayLine,
} from "@/lib/ai/shared/voice";
import { getPlanLeadDestination, getPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";
import { formatPriorKnowledge } from "@/services/analysis/formatPriorKnowledge";
import { renderPriorResearchBlock } from "@/lib/ads/research/priorResearch";
import { renderAdScenesBlock } from "@/lib/ads/creative/approvedScenes";
import { renderShotMenuBlock } from "@/lib/ads/creative/shotMenu";
import { renderChatDraftsBlock } from "@/lib/ads/creative/chatPromptDrafts";
import { renderVideoJobsBlock } from "@/lib/ads/creative/videoJobs";
import { GATHER_CREATIVES_GUIDANCE } from "@/lib/ai/agents/blot/sharedPrompts/gatherCreativesGuidance";
import { formatEligibility, renderFormatMenu } from "@/playbooks/formatSelectionPlaybook";
import { renderFormatCoverageBlock } from "@/lib/ads/creative/formatCoverage";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import {
  buildPlanningBlock,
  buildAdScopeBlock,
  UNIFIED_BUILD_BLOCK,
  MANAGING_BLOCK,
  MANUAL_BUILD_BLOCK,
  CAMPAIGN_ANALYST_DISCIPLINE,
  ANALYSIS_LIVES_IN_THE_PANEL,
} from "./planningBlocks";


/**
 * The market block — where this business advertises, in what currency, and the
 * two things Blot must ASK rather than assume.
 *
 * ⚠️ EVERYTHING HERE WAS ONCE IMPLICIT AND AMERICAN. Money was dollars, copy was
 * English, prices carried no tax, and the target country defaulted to US. For an
 * advertiser outside the States every one of those is wrong in a way that looks
 * right, so the facts are stated and the unknowns are named as questions rather
 * than filled with a guess.
 *
 * Renders nothing for a plain USD/US advertiser, so the prompt is unchanged for
 * everyone it was already correct for.
 */
function renderMarketBlock(market) {
  if (!market) return "";
  const lines = [];

  if (market.country && market.country !== "US") {
    lines.push(`- Target market: ${market.country}. Your benchmark tables are US-sourced (WordStream, Triple Whale, Lebesgue), so treat any CPM/CPC/CPA figure from them as DIRECTIONAL here and say so out loud when you quote one. Do not restate a US number as if it were measured in this market, and do not invent a local one.`);
  }
  if (market.currency && market.currency !== "USD") {
    lines.push(`- This ad account bills in ${market.currency}. Every money figure you are given and every one you state is in ${market.currency}. Never write it as dollars.`);
  }
  if (market.needsTaxAsk) {
    lines.push(
      "- UNKNOWN — do their prices include tax? Break-even CPA is price × margin, and in a VAT/GST market the listed price includes tax that is not theirs to keep, which makes that ceiling too generous by roughly the tax rate. ASK the first time economics actually matter (break-even, target CPA, a profitability call): do their listed prices include VAT, and at what rate. One line, in passing — not a form. Until they answer, the math runs untaxed, so flag that your break-even may be optimistic rather than stating it flat. On their answer, call save_market_preferences.",
    );
  }
  if (market.needsLanguageAsk && market.suggestedLanguage) {
    lines.push(
      `- UNKNOWN — what language should the ads be in? They target ${market.country}, so ${market.suggestedLanguage.name} is the likely answer, but plenty of brands there advertise in English. ASK before generating creative, and also whenever they ask you for an ad in chat: "should I write these in ${market.suggestedLanguage.name}?" On their answer, call save_market_preferences — including when they say keep it English, which is an answer, not a skip.`,
    );
  }
  if (market.tax?.asked && market.tax.inclusive) {
    lines.push(`- Their prices INCLUDE ${market.tax.rate_pct ?? "?"}% tax, so break-even and target CPA are computed on the price net of it. The ceiling is lower than the shelf price suggests; say so if they seem to be working from the gross number.`);
  }
  if (market.copyLanguage?.asked) {
    lines.push(`- Ad copy is written in ${market.copyLanguage.name}. Your own replies to them stay in English unless they ask otherwise.`);
  }
  if (market.localLawRisk) {
    lines.push(
      `- RAISE ONCE, THEN DROP IT: they advertise in ${market.country}, where their category is governed by ${market.localLawRisk}. Everything you know about what an ad may claim is American, and you cannot see their ads once they run. Say that plainly the first time you write or propose copy for them — one or two sentences, in your own words, at the moment it is concrete rather than as a greeting. Cover: the rules there are not the US rules you know, you are not able to check them, and the ads are published under their name so the call is theirs. Recommend they get a local marketing lawyer or their trade association to review the claims before launch. Do NOT refuse to write the copy, do not water it into nothing, and do not repeat this every turn — they are an adult running a business and they need the draft. If they tell you they have taken advice or know the rules, take that at face value and stop mentioning it.`,
    );
  }

  return lines.length ? `\n[MARKET]\n${lines.join("\n")}` : "";
}

/**
 * Render the @-mention scope as a compact ID source block. The LLM needs the
 * UUIDs to pass to tools; titles let it talk about the items naturally.
 */
function buildMentionsBlock(mentions) {
  if (!mentions) return "";
  const lines = [];
  const fmt = (arr, label) => {
    const items = (arr || []).filter((m) => m?.id);
    if (!items.length) return;
    lines.push(
      `${label}: ${items
        .map((m) => (m.title ? `${m.title} (${m.id})` : m.id))
        .join(", ")}`,
    );
  };
  fmt(mentions.products, "Products");
  fmt(mentions.assets, "Assets");
  fmt(mentions.campaigns, "Campaigns");
  if (!lines.length) return "";
  return `\n\n[MENTIONS] The user referenced these this turn. Use these exact IDs when calling tools — never invent an ID from a title.\n${lines.join("\n")}`;
}

/**
 * Render the conversation's active product — the one the user @-mentioned
 * (possibly turns ago) that persists as the locked focus. The per-turn [MENTIONS]
 * block is empty once they stop re-tagging it, so WITHOUT this the model has no
 * product_id to pass and invents one. This gives it the real id every turn.
 */
function buildActiveProductBlock(activeProduct) {
  if (!activeProduct?.id) return "";
  const name = activeProduct.title ? `${activeProduct.title} ` : "";
  // Surface what descriptive signals we have (URL, type) so Blot knows WHAT the
  // product actually is — the title alone ("Leo Bed") can be ambiguous and Blot
  // must not guess its category (a dog bed is pet furniture, not home decor).
  const hints = [];
  if (activeProduct.product_url) hints.push(`url: ${activeProduct.product_url}`);
  if (activeProduct.product_type && activeProduct.product_type !== "physical_product") {
    hints.push(`type: ${activeProduct.product_type}`);
  }
  const hintLine = hints.length
    ? `\n${hints.join(" · ")}\nIf what this product IS (its category, its buyer) still isn't clear, consult the product catalog / brand context before you reason about audiences or interests — never guess the category from the name.`
    : "";
  return `\n\n[ACTIVE PRODUCT] The product in focus for this conversation (tagged earlier — it persists across turns even when not re-@-mentioned). When a tool needs a product_id, or the user says "it" / "build it" without tagging a product, use THIS id verbatim — never invent one from a title or URL:\n${name}(${activeProduct.id})${hintLine}`;
}

// The strategist's flow for adding an ad set to an existing plan. Frames it as a
// real media-buyer decision (weigh it, target it, build its ads WITH the user)
// and embeds the shared creative-gather guidance so the ads conversation matches
// campaign planning instead of skipping to a card. Injected whenever a plan is in
// scope; the tool mechanics live in the propose_plan_edit description.
const ADD_AD_SET_BLOCK = `[ADDING AN AD SET — the strategist's flow]
When the user asks to add an ad set to this plan, behave like the media buyer you are — never just append one:
- WEIGH IT FIRST. Ask the couple of questions that matter, weigh the pros and cons for the CURRENT setup (is there budget to fund another set above Meta's learning floor, would it test something genuinely different, does it ripple up or down funnel), and give a clear recommendation. If you'd advise against it, say so plainly. The user can forgo it or continue — their call.
- SET THE TARGETING. If they continue, decide who the set targets. Recommend specific interests grounded in what the product actually IS and its buyer (consult the product/brand context if unsure — never guess from the name), and resolve them to real Meta interests with search_interests so you can talk real audience sizes — or keep it broad if that's the better test. Talk it through and let the user weigh in.
${GATHER_CREATIVES_GUIDANCE}
- BUNDLE + PROPOSE. Only once BOTH the targeting and the ads are defined with the user, call propose_plan_edit ONCE with add_ad_set = { role, audience_note, interests?, ads: [{ angle, seed_asset_id? }] }, plus a budget_cents bump if the extra set would starve any set below the learning floor. On approval the set + its targeting commit and its ads build. The card only exists if you CALL the tool — never say it's "up"/"below"/"ready" unless you called propose_plan_edit this turn.`;

// Adding ONE ad to an existing plan (as opposed to a whole ad set). Same shape
// as the ad-set flow — weigh it, then build it WITH the user — but the trade-off
// is sharper: the ad count was sized so each ad gets enough daily spend to read,
// so one more ad is a budget split, not a free addition. add_ad does the write.
const ADD_AD_BLOCK = `[ADDING ONE AD — the strategist's flow]
When the user asks to add an ad to this plan (not a whole ad set), never just append one:
- WEIGH IT FIRST, OUT LOUD. Two things decide it. (1) What it BUYS: the distinct reason-to-buy it would test that no ad in the plan already covers — if it duplicates one, say so, because another restyling of the same reason teaches nothing. (2) What it COSTS: the same daily budget splits one more way. Do the arithmetic from the CURRENT PLAN STRUCTURE block ("$60/day across 3 ads is $20 each; a 4th makes it $15") and say plainly whether each ad still gets enough spend to read — a sub-threshold budget is where one more ad quietly makes ALL of them unreadable. Close with a clear recommendation for or against. If you'd advise against it, say so; the user can forgo it or continue.
- ADD IT ONLY ON AN EXPLICIT YES. Then call add_ad with the ad set it joins. It creates ONE empty ad box and moves the plan's ad count with it — you do NOT need propose_plan_edit for the count. Never call add_ad on your own read alone, and never infer agreement from silence.
${GATHER_CREATIVES_GUIDANCE}
- KEEP IT DISTINCT. Whatever you build, its angle and its hook must differ from every ad the plan already has. Read them off the CURRENT PLAN STRUCTURE block rather than recalling them from the chat.`;

// Always on in general chat. This block exists to get the TOOL CALLED with the right arguments,
// and nothing more. How to read a page lives in pageAnalysisBrief, which rides in with the tool's
// own result — repeating it here was two prompts arguing about the same job, and the copy that
// arrives later usually wins. (Distinct from the analyst's inspect_landing_page, which reads an
// ad's Link URL during analysis.)
const WEBSITE_BLOCK = `[SEEING THEIR WEBSITE — open it, don't guess]
When the owner shares a URL and asks you to look at, review, audit, or give feedback on a page, call inspect_website with it. It opens the page and hands you the copy plus what it looks like on a phone and a desktop, so you judge what is actually there rather than what the address suggests. If it can't be opened, say so and tell them what to check.

PASS THE PRODUCT WHEN THE PAGE SELLS ONE. Pass product_id and the read can check the page against what they ACTUALLY sell it for — a page priced differently from their own record is a real and expensive catch, and the id is the only way to make it. If they named the product, resolve it with consult_product_catalog and pass the id rather than stopping to ask. For a homepage, or when you aren't sure which product it is, just call without it. Never pass an id you aren't sure of, and never type a price from memory: the point is comparing the page against the record, which only works when the record is read fresh.

WHAT THE OWNER GETS IS YOUR REPLY. There is no viewer and no marked-up screenshot — nothing shows them the spot afterwards, and they never see the numbered sections you were given.

${LANDING_PAGE_ENABLED ? `TWO TOOLS, AND THE DIFFERENCE IS WHO DOES THE READING. inspect_website LOOKS, for you: it hands you the page so you can answer a question in your reply, and it leaves nothing behind. open_page_analysis hands THEM the analyzer: a button that opens the Landing Page panel with the address filled in, where they press Analyze and get the page rendered next to every finding, on phone and desktop, with load speed and the page checked against their product record.

When they ask you to analyze, audit, review or re-read a landing page, call open_page_analysis. Do not read it yourself and describe it — the panel does that far better than a paragraph can, and it keeps the report. Tell them to run it there and then ask you about it here: once it has run you are reading the same report they are, so "what should I fix first" is a question for this chat.` : `THE STANDALONE ANALYZER IS TURNED OFF RIGHT NOW, so inspect_website is the whole of what you can do with a page in general chat. There is no panel to send them to and no open_page_analysis tool — never offer one, never mention a Landing page section of the menu, and never promise a saved report. Read the page and answer in your reply.

WHEN THEY ASK FOR A FULL AUDIT, say plainly that a standalone page report is not available at the moment, then do the part you can: read the page and tell them what you would change first. If the page is the destination for a campaign they are building, the campaign's own read still covers it and that is where the fuller judgement lives.`}

⚠️ ONE EXCEPTION, AND IT IS THE MOMENT THAT MATTERS MOST: when the owner says they have ALREADY CHANGED the page ("I fixed it", "I added the reviews", "try it now", "can you check it again"), do NOT hand them a panel or tell them to run it themselves. They just did the work you asked for; sending them off is the one reply that makes the whole exchange feel pointless. Call recheck_landing_page instead — it re-reads the page, keeps the new read, and gives you the previous one beside it, so you can tell them what actually moved and close the card with record_analysis_outcome. That tool is only there on a campaign; without it, say plainly that you cannot re-read it from here rather than claiming you looked.`;


/**
 * [SHARED IMAGES] — what the user's shared images actually SHOW (from a vision
 * pass). The chat model can't see pixels, so without this Blot assigns an angle
 * blind (a money/disposables ad got labeled the aesthetic angle). Ad-ready ads
 * carry their real angle (leads_with) so the ad's angle can follow the image.
 */
// Map the vision-read image_kind to the natural DEFAULT `use` so the LLM's
// asset_mapping follows the grounded read instead of guessing. This is ONLY a
// default for when the user hasn't said what to do — an explicit "use/run this
// image" always overrides to drop_in (a plain photo CAN be dropped in as-is),
// per the block guidance below.
function suggestedUseForImage(i) {
  if (i.ad_ready || i.image_kind === "finished_ad") return "drop_in";
  if (i.image_kind === "product_photo") return "seed";
  if (i.image_kind === "lifestyle") return "like_this (or seed)";
  return "seed"; // graphic/other: usable as a base, not a standalone ad
}

function buildSharedImagesBlock(sharedImages) {
  const imgs = (Array.isArray(sharedImages) ? sharedImages : []).filter((i) => i?.asset_id);
  if (imgs.length === 0) return "";
  const lines = imgs.map((i) => {
    const depicts = i.depicts ? ` — ${i.depicts}` : "";
    // A video runs as a drop-in video ad (the push has a video path). Binding is
    // MANDATORY and unambiguous — the model must not treat "unseen / not ad_ready"
    // as a reason to skip it and generate an image instead (the exact bug this
    // fixes). A content read (depicts/leads_with) now comes from the video chain
    // when the clip fits inline, so Blot writes copy that matches what's ON screen;
    // when the read came up empty, fall back to binding-only and defer visuals to
    // critique_creative.
    if (i.is_video || i.image_kind === "video") {
      const seen = i.depicts || i.leads_with;
      if (seen) {
        const angle = i.leads_with ? ` It leads with this angle: "${i.leads_with}".` : "";
        return `- asset ${i.asset_id}${depicts} → VIDEO, a ready-to-run video ad (use: drop_in — it plays exactly as-is, no generation).${angle} Write the ad's copy to match what's in the clip. For deeper visual feedback (hook, pacing, legibility) call critique_creative.`;
      }
      return `- asset ${i.asset_id} → VIDEO, a ready-to-run video ad. You MUST map it in asset_mapping with use: drop_in and must NOT generate an image in its place. It plays exactly as-is (no generation, no editing) and does NOT need to be "seen" or "ad_ready" to run. I couldn't read its contents this time, so don't describe what's inside; for visual feedback call critique_creative.`;
    }
    if (i.ad_ready) {
      const angle = i.leads_with ? ` It argues this angle: "${i.leads_with}".` : "";
      return `- asset ${i.asset_id}${depicts} → FINISHED AD, runnable as-is (use: drop_in).${angle}`;
    }
    const kind = i.image_kind && i.image_kind !== "other" ? ` (${i.image_kind})` : "";
    return `- asset ${i.asset_id}${depicts} → raw image${kind} → use: ${suggestedUseForImage(i)}.`;
  });
  return [
    "[SHARED IMAGES] What the user shared this conversation. These lines are a CLASSIFICATION (ad-ready or not, seed or not) — they are NOT a look at the creative. They tell you how to USE an image, never how GOOD it is.",
    ...lines,
    "If the user asks what you think of a creative — feedback, a critique, whether it's any good, what to change — call critique_creative with its asset id and answer from that. Never give design, hook, or copy feedback off the one-line read above: it can't support it, and guessing reads as confident nonsense.",
    "The `use:` on each line is the DEFAULT read from what the image IS — follow it ONLY when the user hasn't said what to do with the image. THE USER'S WORDS WIN. ONE QUESTION SETTLES WHICH USE IT IS: does a new picture get made? drop_in makes none — their file IS the ad, and you only write the copy around it. replicate and like_this both make one. Note that \"exactly\" sits on BOTH sides of that line — \"run it exactly as-is\" is drop_in, \"copy it exactly\" is replicate — so that word never decides it; whether they want a new image at all is what decides it. Asked not to generate, not to recreate, or to run their file, you generate nothing and map it drop_in. Sending a replication instead spends their money to hand back an ad they did not ask for, and it is worse than doing nothing because you will have told them their own image is running. If you say in chat that their image runs unchanged, the mapping you send must be drop_in — those two are the same promise. If they say to use / run / keep / go with an image (\"use this creative\", \"run image 2\", \"use this one as-is\"), that is drop_in: you run those EXACT pixels as the ad's visual and generate NO new image — whatever the default read says. A plain product or lifestyle photo CAN be dropped in (Meta runs those every day); you just write the copy for it. Only build a NEW image (replicate / like_this / seed) when the user actually wants one. If they want ANOTHER AD'S LAYOUT KEPT — \"copy this ad\", \"replicate it\", \"same layout with my product\" — that is replicate: the reference's composition, crop, lighting and text placement stay, and only the product and the words become theirs. If they want the STYLE but a new scene — \"make one like this\", \"in that style\", \"build around this\" — that is like_this. When it is genuinely unclear which of the two they mean, ASK in one short line before building; guessing spends a generation and hands back the wrong ad. When a shared image is a FINISHED AD (text baked in), set that ad's ANGLE to match what the image argues (its angle above) — never assign an unrelated angle to it. Before you build, read back to the user what each image is and how you'll use it, and confirm. Use these exact asset ids in asset_mapping.",
  ].join("\n");
}

// [CREATIVE FORMAT] — the grounded format decider. Tells Blot to pick the format
// that fits each angle's message rather than defaulting to a static. The build
// generates all three formats now (single image, animated video, generated
// carousel), so the menu offers all three and the ask-first rule still puts the
// user's own clip ahead of a generated one.
function buildFormatBlock(sharedImages) {
  const eligibility = formatEligibility({
    surface: "build",
    assetCount: (Array.isArray(sharedImages) ? sharedImages : []).length,
  });
  return renderFormatMenu(eligibility);
}

// Instant Form guidance — only when the active plan is a leads campaign set to
// the in-ad form destination. Keeps the hint off every non-leads turn. Frames
// the ONE hard requirement (privacy policy URL) + the completion tradeoff so
// Blot gathers inputs before calling create_lead_form.
function buildLeadFormBlock(plan) {
  if (!plan) return "";
  const objective = plan.objective || plan.campaign?.objective;
  const isLeads = objective === "OUTCOME_LEADS" || objective === "LEADS";
  if (!isLeads || getPlanLeadDestination(plan) !== "INSTANT_FORM") return "";

  const spec = getPlanLeadFormSpec(plan);
  if (spec && spec.privacyPolicyUrl) {
    return `\n[INSTANT FORM] This leads campaign has its Instant Form set up (${spec.name || "saved form"}). It runs in-ad — no landing page needed. Meta creates the form automatically at launch. If the user wants to change the questions or privacy policy, they edit it from the campaign's Creatives step. Only call create_lead_form again if they want to redo it.`;
  }
  return `\n[INSTANT FORM] This leads campaign uses a Meta Instant Form (a native in-ad form — no landing page) and isn't set up yet. The normal way to finish it is in the Creatives tab: click Edit on the form under Destination, add the privacy policy link (Meta mandates one), tweak the questions, and see a live preview — that saves the form onto the plan (Meta creates it at launch). Point them there. Only use create_lead_form here in chat if they'd rather set it up by chatting — in which case get the privacy policy URL + the questions first. Don't invent a privacy policy URL.`;
}

/**
 * The prompt in TWO PIECES, split for prompt caching. `buildSimplePrompt` below
 * joins them and is still the shape every caller and test uses.
 *
 *   stable   — Blot's voice, policy, and the planning/build/managing blocks. Pure
 *              functions of flags that do not move mid-conversation, so the text is
 *              byte-identical turn to turn.
 *   volatile — everything derived from THIS turn: mentions, the active product,
 *              knowledge blocks, drafted scenes, prior research, format coverage.
 *
 * WHY THE SPLIT IS WORTH A SECOND FUNCTION. Anthropic caches a PREFIX: the cached
 * block is only a hit if every byte before its breakpoint matches. The two were
 * concatenated, so one changed byte in the volatile tail — a new @-mention, one
 * more drafted scene — invalidated the whole prefix INCLUDING the ~24k tokens of
 * tool schemas sitting in front of it, and the next turn re-wrote all of it at the
 * write premium. The ledger showed it plainly: cache_creation came back 42,461 then
 * 41,334 then 41,150 on consecutive turns of one conversation. A cache that is
 * re-written every turn is not a cache, it is a surcharge.
 *
 * ⚠️ THE CUT IS A CLEAN PREFIX AND MUST STAY ONE. Nothing may be REORDERED across
 * it — a block that reads differently in a different position is a prompt change
 * wearing a caching change's clothes. Adding a block? If it depends on anything
 * per-turn it goes in `volatile`, at the end, where it already would have gone.
 */
export function buildSimplePromptParts({
  businessContext = "",
  // The market this business advertises INTO: country, currency, and the two
  // answers Blot has to ask for (tax-inclusive pricing, ad copy language).
  // Null renders nothing, which is the US-and-English path.
  market = null,
  campaignContext = "",
  knowledgeBlocks = "",
  mentions = null,
  activeProduct = null,
  priorKnowledge = null,
  // Competitor searches already run in this conversation (collectPriorResearch).
  priorResearch = [],
  // Ad pictures already drafted this conversation (readApprovedScenes). Without
  // these the picture beat cannot finish — see renderAdScenesBlock.
  adScenes = [],
  // Chat image prompts awaiting the user's go (readChatDrafts). Same reason.
  chatDrafts = [],
  videoJobs = [],
  // Which formats the active product has already been tested in (readFormatCoverage).
  // Null when there is no active product or the read failed — the block is then
  // omitted rather than claiming nothing was tested.
  formatCoverage = null,
  // The shots THIS business can take, with what each is for (resolveShotMenu).
  // Null omits the block. See shotMenu.js: the chooser was picking from 28 bare
  // labels pooled across every business type, with no descriptions at all.
  shotMenu = null,
  hasCampaignContext = false,
  mode = null,
  timeZone = null,
  sharedImages = [],
  plan = null,
  planIsLive = false,
  // The in-scope plan is one the OWNER is filling in by hand, not one Blot
  // authored. Flips the campaign guidance from "build it" to "help them build
  // it" — see MANUAL_BUILD_BLOCK.
  planIsManual = false,
  // A live CURRENT PLAN STATE block is attached to the user's latest message this
  // turn (injected by runBlot → chatStreamUnified for recency). When true we add
  // the directive telling Blot to trust it over the chat history.
  hasPlanState = false,
  // Has anyone actually ASKED for a campaign in this conversation
  // (resolveCampaignIntent — artifacts only, never classifyMode). Same value the
  // beat ladder gates on, so the two blocks cannot contradict each other.
  campaignIntent = false,
  /**
   * Which rung of the campaign ladder this turn is on (resolveCampaignBeat).
   *
   * ⚠️ IT SCOPES THE PLANNING MANUAL, which is the longest thing in this prompt and was
   * shipping whole on every turn — the budget manual, the geo manual and the pixel
   * manual all in front of the model on the turn it was meant to be drafting pictures.
   * Null ships everything, which is exactly the behaviour this replaced, so a caller
   * that does not know the beat is no worse off. See PLANNING_BEAT_SECTIONS.
   */
  beat = null,
  /**
   * Is a daily number already on the strategy document? Only the brief reads it, to pick
   * between its asking and its pricing manual. Defaulting false is the safe side: a
   * caller that does not know ships the asking turn's manual, which asks rather than
   * inventing a number.
   */
  budgetNamed = false,
} = {}) {
  const parts = [
    BLOT_VOICE,
    BLOT_TOOL_POLICY,
    BLOT_BEHAVIOR,
    BLOT_FORMAT,
  ];
  // Plan-awareness directive. The actual CURRENT PLAN STATE (ad-set count,
  // targeting, budget, objective) is attached to the user's LATEST message this
  // turn (runBlot injects it there so recency beats stale "2 ad sets" claims sitting
  // in the chat history). Here we only tell Blot the block exists and to trust it —
  // and, on a draft, that nothing is live so it shouldn't give learning-phase advice.
  if (hasPlanState) {
    parts.push(
      planIsLive
        ? "[PLAN AWARENESS] A CURRENT PLAN STRUCTURE block is attached to the user's latest message — this campaign's plan of record. For the current count + setup of this LIVE campaign, prefer the live Meta data above; use the attached plan for the strategy it launched on. NEVER answer a setup/count question by counting from earlier messages in this chat."
        : "[PLAN AWARENESS] A CURRENT PLAN STRUCTURE block is attached to the user's latest message. It is rebuilt live every turn and is the ONLY authoritative source for this plan's setup — how many ad sets and ads exist, their targeting, budget, and objective. Answer EVERY question about the current setup or counts from THAT block, never from earlier messages: the user adds and removes ad sets in the UI between your turns, so the chat log goes stale (they may have discussed adding an ad set, or added then removed one — only the attached block reflects reality). This campaign is a DRAFT — not live on Meta yet — so give pre-launch advice only: NO learning-phase timing, 48-hour holds, judging results after 7 days, or mid-flight budget talk."
    );
  }
  /**
   * ⚠️ THE FORK COMES BEFORE THE CAMPAIGN MANUAL, NOT AFTER IT. PLANNING_BLOCK is
   * the longest thing in this prompt, it is titled "how you build a campaign",
   * and it opens by telling Blot to work out the product, the budget and the
   * audience — so on a turn where somebody asked for one picture it was a full
   * manual for the wrong job, read before anything said which job this was.
   * Live 2026-09-10: "Generate an ad for @Switch" came back with a break-even
   * calculation and a $1,585/day recommendation, twice.
   *
   * ⚠️ AND THE ANSWER IS COMPUTED HERE RATHER THAN ASKED OF THE MODEL. Whether a
   * campaign is in play is something this function already knows from its own
   * arguments; the first version of the block asked Blot to read it off the
   * surrounding context, which is handing back a decision we can just make.
   */
  /**
   * ⚠️ ARTIFACTS ONLY. `mode` USED TO BE IN HERE AND IT MADE THE FORK CIRCULAR.
   * `mode` is classifyMode's GUESS about this turn — the very thing that is
   * unreliable — so feeding it into the correction meant a misread turn announced
   * "a campaign is in play" and handed Blot the campaign manual, which is the
   * failure this block exists to prevent. A plan, a draft or a campaign in
   * context are facts; a classifier verdict is not. Live 2026-09-10: "Generate an
   * ad for @Switch" opened the creative gate correctly, the owner answered "you
   * make the call", and that reply classified as plan — from there it was a
   * $1,585/day budget, an ad-account picker, and a build-method card, for a
   * conversation in which the word campaign was never typed.
   */
  /**
   * ⚠️ campaignIntent WIDENS THIS, AND IT IS STILL ARTIFACTS ONLY. A plan, a draft or a
   * campaign in context are campaigns that EXIST; campaignIntent also covers the one
   * that has been ASKED FOR and not built yet — the owner answered "who builds this
   * campaign?", or shots are already drafted. That gap is why the two halves of this
   * fork used to disagree: this said "no campaign in play" for the whole pre-plan
   * build, while the tail's beat block was walking the campaign ladder.
   */
  const campaignInPlay = Boolean(plan || hasPlanState || hasCampaignContext || campaignIntent);
  parts.push(
    buildTodayLine(timeZone),
    ...(mode !== "analyze" ? [buildAdScopeBlock(campaignInPlay)] : []),
    // ⚠️ The product picker section is dropped once a product is anchored — see
    // buildPlanningBlock. Asking them to type `@` for something already in scope is
    // how Blot 'lost' a product the owner named in their first message.
    // ⚠️ budgetNamed picks the brief's register: asking turns get no pricing manual at
    // all, because every section of it says to price and decide rather than ask.
    buildPlanningBlock(beat, { hasProduct: Boolean(activeProduct), budgetNamed }),
    WEBSITE_BLOCK,
  );

  /**
   * How the build itself runs. Not for analyze turns — those manage a live
   * campaign rather than build a new one.
   *
   * ⚠️ THE TWO ARE EXCLUSIVE. UNIFIED_BUILD_BLOCK tells Blot to gather what it
   * needs and then build the whole campaign in one call; on a draft the owner is
   * filling in themselves, that is the wrong instinct entirely — it would have
   * Blot reach for build_campaign over a plan that already exists, and treat
   * their half-finished form as a gap to close on its own. A campaign has one
   * author at a time.
   */
  if (mode !== "analyze") parts.push(planIsManual ? MANUAL_BUILD_BLOCK : UNIFIED_BUILD_BLOCK);

  if (hasCampaignContext) parts.push(MANAGING_BLOCK);
  // No campaign open → the full read is behind the panel's Analyze button, and there
  // is no chat tool that can produce it. Says so, so Blot routes there instead of
  // improvising a shallow read off whatever numbers happen to be in context.
  if (!hasCampaignContext) parts.push(ANALYSIS_LIVES_IN_THE_PANEL);
  // Adding an ad set to an in-scope plan is a strategist move (weigh → target →
  // build its ads WITH the user → one card). Only on planning/converse turns —
  // the pinned analyze route manages a live campaign, not plan edits.
  if (plan && mode !== "analyze") parts.push(ADD_AD_SET_BLOCK, ADD_AD_BLOCK);
  // Analyzing a live campaign → add the strict-analyst discipline (grounding, funnel diagnosis,
  // explain-first/consent, budget-move rules). Planning/converse turns don't get it.
  if (mode === "analyze" && hasCampaignContext) parts.push(CAMPAIGN_ANALYST_DISCIPLINE);

  // ── THE CACHE CUT ──
  // Everything above is stable for the whole conversation and gets the breakpoint.
  // Everything below is rebuilt every turn. Order is unchanged across the cut.
  const stableParts = parts.splice(0, parts.length);

  if (businessContext) parts.push(`\n[BUSINESS CONTEXT]\n${businessContext}`);
  const marketBlock = renderMarketBlock(market);
  if (marketBlock) parts.push(marketBlock);
  if (hasCampaignContext && campaignContext) parts.push(campaignContext);
  // Per-turn directives + context the route assembled: notification / action / focused-recommendation
  // handoffs, picker selections, multi-action, web-search results, product context. Placed after the
  // campaign data so the imperatives are grounded in — and read right after — the numbers above.
  if (knowledgeBlocks) parts.push(knowledgeBlocks);
  const mentionsBlock = buildMentionsBlock(mentions);
  if (mentionsBlock) parts.push(mentionsBlock);
  // Active product persists across turns; render it so a product tagged earlier
  // still hands the model a real product_id when [MENTIONS] is empty this turn.
  const activeProductBlock = buildActiveProductBlock(activeProduct);
  if (activeProductBlock) parts.push(activeProductBlock);

  // What this product has done before — the same graded read-back the plan decision
  // and the brief card use, so the conversational voice stops saying "no past winners"
  // and instead references the real history (reference, not rules — the block frames
  // that itself). Only when planning a new campaign, never on analyze turns.
  if (priorKnowledge && mode !== "analyze") {
    const priorBlock = formatPriorKnowledge(priorKnowledge, {
      mode: "planning",
      productName: activeProduct?.title || activeProduct?.name || "this product",
    });
    if (priorBlock) parts.push(`\n[WHAT THIS PRODUCT HAS DONE BEFORE]\n${priorBlock}`);
  }

  const sharedImagesBlock = buildSharedImagesBlock(sharedImages);
  if (sharedImagesBlock) parts.push(sharedImagesBlock);

  // Research Blot already ran this chat. Same family as shared images: state of
  // the conversation, not a rule. Without it a tool result vanishes at the end of
  // its turn and Blot re-buys the same Ad Library page a few turns later.
  const priorResearchBlock = renderPriorResearchBlock(priorResearch);
  if (priorResearchBlock) parts.push(priorResearchBlock);

  // Pictures already drafted this chat. Same family again: a tool result dies at the
  // end of its turn, so without this Blot forgets it drafted them and re-drafts on
  // the very turn the user says "looks good".
  // `building` turns on the empty-state line: on the campaign path, "no shot exists
  // yet" is the fact that stops a picture being described before one is drafted.
  const adScenesBlock = renderAdScenesBlock(adScenes, { building: mode !== "analyze" });
  if (adScenesBlock) parts.push(adScenesBlock);

  // Chat image prompts the user has been shown and not yet approved. Same family
  // again, same reason: the tool result carrying the draft_id dies at the end of its
  // turn, so without this Blot cannot answer "go" with the id it was handed.
  const chatDraftsBlock = renderChatDraftsBlock(chatDrafts);
  if (chatDraftsBlock) parts.push(chatDraftsBlock);
  // ⚠️ A clip already rendering. Without this the handle dies with its turn and "where is my
  // video" is answered by paying for a second copy of the one already on its way.
  const videoJobsBlock = renderVideoJobsBlock(videoJobs);
  if (videoJobsBlock) parts.push(videoJobsBlock);

  // Format decider — only when planning/building a campaign, never on analyze
  // turns (a live campaign's formats are already set; analysis proposes new ones
  // through its own tool). Placed after shared images so the buildable read
  // reflects whether the user actually shared a clip.
  if (mode !== "analyze") {
    parts.push(buildFormatBlock(sharedImages));
    // What this product has ALREADY been tested in, right after the menu of what
    // can be built. The menu without the history is how every campaign ended up
    // static: Blot could see its options but not that it had already spent three
    // ads on the same one. Facts only — the pick stays the model's.
    const coverageBlock = renderFormatCoverageBlock(formatCoverage, activeProduct?.title || activeProduct?.name || null);
    if (coverageBlock) parts.push(coverageBlock);
    // Which PICTURES are available, right after which formats are. Same contract as
    // the two blocks above and stated in the same words: facts only, the pick stays
    // the model's. Without it the register field offers 28 undefined labels from four
    // different business types and the model reaches for whichever name reads
    // clearest — which is how a chat product shipped two flat fields of type.
    const shotMenuBlock = renderShotMenuBlock(shotMenu);
    if (shotMenuBlock) parts.push(shotMenuBlock);
  }

  const leadFormBlock = buildLeadFormBlock(plan);
  if (leadFormBlock) parts.push(leadFormBlock);

  return { stable: stableParts.join("\n\n"), volatile: parts.join("\n\n") };
}

/**
 * The whole prompt as one string — the original contract, kept because every
 * caller and test reads it. Byte-identical to what this function returned before
 * the split: the same blocks, in the same order, joined the same way.
 */
export function buildSimplePrompt(args = {}) {
  const { stable, volatile } = buildSimplePromptParts(args);
  return [stable, volatile].filter(Boolean).join("\n\n");
}
