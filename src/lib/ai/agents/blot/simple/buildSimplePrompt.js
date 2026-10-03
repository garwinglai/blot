/**
 * Simplified Blot system prompt — the "bring the LLM back" spike.
 *
 * ONE prompt. No phase blocks, no [NEXT TOPIC], no [PENDING INTAKE CARD], no
 * gap-classifier output, no [ACTIVE PLAN] checklist. Just Blot's voice + the
 * user's real business context + whatever they @-mentioned + (if open) the
 * campaign they're looking at.
 *
 * Reuses the shared voice/behavior/format blocks (those are good and are the
 * single source of truth for HOW Blot talks). [BUILDING A CAMPAIGN] adds the campaign
 * work on top when one has been asked for; the step it is on arrives at the tail.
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
import { renderShotMenuBlock } from "@/lib/ads/creative/shotMenu";
import { renderChatDraftsBlock } from "@/lib/ads/creative/chatPromptDrafts";
import { renderVideoJobsBlock } from "@/lib/ads/creative/videoJobs";
import { GATHER_CREATIVES_GUIDANCE } from "@/lib/ai/agents/blot/sharedPrompts/gatherCreativesGuidance";
import { formatEligibility, renderFormatMenu } from "@/playbooks/formatSelectionPlaybook";
import { renderFormatCoverageBlock } from "@/lib/ads/creative/formatCoverage";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import { CAMPAIGN_BLOCK } from "@/lib/ads/campaignFlow/prompt/campaignBlock";
import {
  buildAdScopeBlock,
  MANAGING_BLOCK,
  MANUAL_BUILD_BLOCK,
  CAMPAIGN_ANALYST_DISCIPLINE,
  ANALYSIS_LIVES_IN_THE_PANEL,
} from "./modeBlocks";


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
      "- UNKNOWN — do their prices include tax? Break-even CPA is price × margin, and in a VAT/GST market the listed price includes tax that is not theirs to keep, which makes that ceiling too generous by roughly the tax rate. ASK the first time economics actually matter (break-even, target CPA, a profitability call): do their listed prices include VAT, and at what rate. One line, in passing — not a form. Until they answer, break-even is figured on the full listed price, so flag that it may be optimistic rather than stating it flat. On their answer, call save_market_preferences.",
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
 * [SHARED IMAGES]: what each image the owner shared is, from a vision pass, so an ad
 * built on one argues what the image argues. A classification, not a critique.
 */
function imageLine(i) {
  const depicts = i.depicts ? `: ${i.depicts}` : "";
  if (i.is_video || i.image_kind === "video") {
    const angle = i.leads_with ? ` It leads with "${i.leads_with}".` : "";
    return `- asset ${i.asset_id}${depicts} → VIDEO AD. It runs as it is and cannot be regenerated.${angle}${i.depicts || i.leads_with ? "" : " Its contents could not be read, so don't describe them."}`;
  }
  if (i.ad_ready) {
    const angle = i.leads_with ? ` It argues "${i.leads_with}".` : "";
    return `- asset ${i.asset_id}${depicts} → FINISHED AD, can run as it is.${angle}`;
  }
  const kind = i.image_kind && i.image_kind !== "other" ? ` (${i.image_kind})` : "";
  return `- asset ${i.asset_id}${depicts} → raw image${kind}: material for a new picture, or run as it is if the owner asks.`;
}

function buildSharedImagesBlock(sharedImages) {
  const imgs = (Array.isArray(sharedImages) ? sharedImages : []).filter((i) => i?.asset_id);
  if (imgs.length === 0) return "";
  return [
    "[SHARED IMAGES] What the owner shared this conversation, classified by a vision pass. It says what each image is, never how good it is.",
    ...imgs.map(imageLine),
    "Asked what you think of a creative, call critique_creative with its asset id and answer from that.",
    "How an image is used turns on one question: does a new picture get made? Running it as it is makes none. Copying its layout or its style makes a new one. \"Exactly\" shows up in both (\"run it exactly as-is\", \"copy it exactly\"), so decide from whether they want a new picture at all, and ask in one line when you can't tell. An ad built on a finished ad argues what that ad argues.",
    "In a campaign strategy, an ad that runs one of these as it is is owner_asset with its asset id, and an ad made from one is owner_reference with its asset id.",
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
 * The prompt in THREE PIECES, split for prompt caching. `buildSimplePrompt` below
 * joins them and is still the shape every caller and test uses.
 *
 *   stable     — Blot's voice, policy, and the planning/build/managing blocks. Pure
 *                functions of flags that do not move mid-conversation, so the text is
 *                byte-identical turn to turn, and across conversations for this user.
 *   convStable — derived from this CONVERSATION but not this turn: the brand kit, the
 *                market, the active product, what the product has done before, the
 *                pictures they shared, prior research, the format and shot menus.
 *                Byte-identical turn to turn until the owner actually changes one.
 *   volatile   — genuinely rebuilt every turn: this turn's directives and mentions,
 *                live campaign numbers, in-flight drafts and video jobs.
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
 * ⚠️ AND ONE CUT WAS NOT ENOUGH, BECAUSE THE SAME ARGUMENT APPLIES AGAIN ONE LEVEL DOWN.
 * `volatile` used to carry the whole context section, so it changed every turn — which
 * put a changing block in front of the CONVERSATION's own breakpoint and made the chat
 * history uncacheable too. Every turn re-wrote the lot at 2x. The ledger, 14 days: 151 of
 * 151 Opus turns paid a cache write, median 34,018 tokens, and turn ONE paid 18,235 with
 * no history to write at all. Writes were 53% of all LLM spend. Most of that section does
 * not move for the life of a conversation, so it now has its own cut and its own
 * breakpoint, and `volatile` is the small remainder that genuinely does move.
 *
 * ⚠️ EACH CUT IS A CLEAN PREFIX AND MUST STAY ONE. Nothing may be REORDERED WITHIN a
 * piece — a block that reads differently in a different position is a prompt change
 * wearing a caching change's clothes. Adding a block? If it depends on anything per-turn
 * it goes in `volatile`, at the end, where it already would have gone. If in doubt it
 * goes in `volatile`: cheap and per-turn beats expensive and wrongly cached, because a
 * block that moves invalidates its own breakpoint AND the conversation's.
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
  // Chat image prompts awaiting the user's go (readChatDrafts). Same reason.
  chatDrafts = [],
  videoJobs = [],
  // Which formats the active product has already been tested in (readFormatCoverage).
  // Null when there is no active product or the read failed — the block is then
  // omitted rather than claiming nothing was tested.
  formatCoverage = null,
  // A campaign step is open (inCampaignFlow). See the blocks it holds back below.
  inCampaignFlow = false,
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
  // Has anyone asked for a campaign in this conversation (hasCampaignIntent: artifacts
  // only, never the classifier). Decides the fork below and whether the campaign block ships.
  campaignIntent = false,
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
  // The fork is computed, not asked of the model: whether a campaign is in play is a fact
  // these arguments already hold.
  const campaignInPlay = Boolean(plan || hasPlanState || hasCampaignContext || campaignIntent);
  const buildingCampaign = campaignIntent && !plan && !hasCampaignContext;
  parts.push(
    buildTodayLine(timeZone),
    ...(mode !== "analyze" ? [buildAdScopeBlock(campaignInPlay)] : []),
    WEBSITE_BLOCK,
  );
  // A draft the owner fills in by hand gets the copilot block; a campaign Blot is
  // building gets the campaign block. A campaign has one author at a time.
  if (mode !== "analyze" && planIsManual) parts.push(MANUAL_BUILD_BLOCK);
  else if (mode !== "analyze" && buildingCampaign) parts.push(CAMPAIGN_BLOCK);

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

  // ── THE FIRST CACHE CUT ──
  // Everything above holds for the whole conversation AND across conversations for
  // this user — voice, policy, the mode blocks. Its own breakpoint.
  const stableParts = parts.splice(0, parts.length);

  /**
   * ── THE SECOND CACHE CUT ──
   *
   * ⚠️ "REBUILT EVERY TURN" WAS TRUE OF THE WHOLE BLOCK AND SHOULD ONLY EVER HAVE BEEN
   * TRUE OF A FIFTH OF IT, AND THAT MISTAKE WAS HALF THE LLM BILL.
   *
   * Anthropic caches an exact byte PREFIX. One uncached block in front of the
   * conversation means every breakpoint behind it can never hit, so the whole of this
   * section plus the entire chat history was re-WRITTEN, at a premium, on every single
   * turn. The ledger, 14 days: 151 of 151 Opus turns paid a cache write, median 34,018
   * tokens — and turn ONE, with no history to write at all, still paid for 18,235 of
   * them. Cache writes were 53% of all LLM spend; the system prompt and tool schemas
   * everyone reaches for first were 8%.
   *
   * (That 53% was measured while PROMPT_CACHE_TTL was "1h", so writes billed at 2x
   * input. The TTL has since dropped to "5m" and 1.25x, which cuts the PRICE of this
   * waste — not its VOLUME, which is what this split is for. Writes are still the
   * largest single line on a campaign-build turn.)
   *
   * Most of what sat here does not move for the life of a conversation: the brand kit,
   * the market, what this product has done before, the pictures they shared. Those go in
   * `convParts` and get the third breakpoint. Only what genuinely changes turn to turn —
   * this turn's directives, mentions, live campaign numbers, in-flight jobs — stays
   * uncached in `turnParts`, where being rebuilt costs one block instead of everything
   * behind it.
   *
   * ⚠️ PUT A BLOCK IN convParts ONLY IF IT IS THE SAME BYTES NEXT TURN. One that moves
   * invalidates this breakpoint AND the conversation's, which is the bug above, rebuilt.
   * Cheap and per-turn beats expensive and cached: turnParts is the safe default.
   *
   * Grouping reorders what used to interleave. The two adjacencies the blocks below
   * document are kept (the turn's directives read right after the live campaign numbers;
   * the format menu reads right after the shared images), and per-turn state now lands
   * LAST, nearest the question — which is where the plan-state block already rides.
   */
  const convParts = [];
  const turnParts = [];

  if (businessContext) convParts.push(`\n[BUSINESS CONTEXT]\n${businessContext}`);
  const marketBlock = renderMarketBlock(market);
  if (marketBlock) convParts.push(marketBlock);
  // Active product persists across turns; render it so a product tagged earlier
  // still hands the model a real product_id when [MENTIONS] is empty this turn.
  const activeProductBlock = buildActiveProductBlock(activeProduct);
  if (activeProductBlock) convParts.push(activeProductBlock);

  // What this product has done before — the same graded read-back the plan decision
  // and the brief card use, so the conversational voice stops saying "no past winners"
  // and instead references the real history (reference, not rules — the block frames
  // that itself). Only when planning a new campaign, never on analyze turns.
  /**
   * ⚠️ NOT WHILE A CAMPAIGN STEP IS OPEN: the step's tail carries its own research, scoped to the
   * step (renderCampaignTail), and the ads are written by their own writer (writeAdIdeas). These
   * four blocks predate both. Harness 2026-10-02: with them in, the gaps step answered three runs
   * in a row with "none of the 33 drafted ads ever ran, here are three angles" (the FORMAT HISTORY
   * line) instead of its one question, past two brief lines telling it not to. Withholding holds
   * where instructing did not, as it did for the angles step.
   */
  if (priorKnowledge && mode !== "analyze" && !inCampaignFlow) {
    const priorBlock = formatPriorKnowledge(priorKnowledge, {
      mode: "planning",
      productName: activeProduct?.title || activeProduct?.name || "this product",
    });
    if (priorBlock) convParts.push(`\n[WHAT THIS PRODUCT HAS DONE BEFORE]\n${priorBlock}`);
  }

  const sharedImagesBlock = buildSharedImagesBlock(sharedImages);
  if (sharedImagesBlock) convParts.push(sharedImagesBlock);

  // Research Blot already ran this chat. Same family as shared images: state of
  // the conversation, not a rule. Without it a tool result vanishes at the end of
  // its turn and Blot re-buys the same Ad Library page a few turns later.
  //
  // Conversation-stable despite growing: research runs on the turn intake closes and
  // then sits still, so it is one invalidation per campaign, not one per turn.
  const priorResearchBlock = renderPriorResearchBlock(priorResearch);
  if (priorResearchBlock) convParts.push(priorResearchBlock);

  // Format decider — only when planning/building a campaign, never on analyze
  // turns (a live campaign's formats are already set; analysis proposes new ones
  // through its own tool). Placed after shared images so the buildable read
  // reflects whether the user actually shared a clip.
  if (mode !== "analyze" && !inCampaignFlow) {
    convParts.push(buildFormatBlock(sharedImages));
    // What this product has ALREADY been tested in, right after the menu of what
    // can be built. The menu without the history is how every campaign ended up
    // static: Blot could see its options but not that it had already spent three
    // ads on the same one. Facts only — the pick stays the model's.
    const coverageBlock = renderFormatCoverageBlock(formatCoverage, activeProduct?.title || activeProduct?.name || null);
    if (coverageBlock) convParts.push(coverageBlock);
    // Which PICTURES are available, right after which formats are. Same contract as
    // the two blocks above and stated in the same words: facts only, the pick stays
    // the model's. Without it the register field offers 28 undefined labels from four
    // different business types and the model reaches for whichever name reads
    // clearest — which is how a chat product shipped two flat fields of type.
    const shotMenuBlock = renderShotMenuBlock(shotMenu);
    if (shotMenuBlock) convParts.push(shotMenuBlock);
  }

  // ── Per-turn, and only what genuinely is ──

  // Live campaign numbers, re-read from Meta every turn.
  if (hasCampaignContext && campaignContext) turnParts.push(campaignContext);
  // Per-turn directives + context the route assembled: notification / action / focused-recommendation
  // handoffs, picker selections, multi-action, web-search results, product context. Placed after the
  // campaign data so the imperatives are grounded in — and read right after — the numbers above.
  if (knowledgeBlocks) turnParts.push(knowledgeBlocks);
  const mentionsBlock = buildMentionsBlock(mentions);
  if (mentionsBlock) turnParts.push(mentionsBlock);

  // Chat image prompts the user has been shown and not yet approved. Same family
  // again, same reason: the tool result carrying the draft_id dies at the end of its
  // turn, so without this Blot cannot answer "go" with the id it was handed.
  const chatDraftsBlock = renderChatDraftsBlock(chatDrafts);
  if (chatDraftsBlock) turnParts.push(chatDraftsBlock);
  // ⚠️ A clip already rendering. Without this the handle dies with its turn and "where is my
  // video" is answered by paying for a second copy of the one already on its way.
  const videoJobsBlock = renderVideoJobsBlock(videoJobs);
  if (videoJobsBlock) turnParts.push(videoJobsBlock);

  // ⚠️ PER-TURN, NOT CONVERSATION-STABLE. It reads the plan, and the plan is exactly
  // what the build and review beats rewrite — caching it would invalidate the whole
  // conversation block on the turns that cost the most.
  const leadFormBlock = buildLeadFormBlock(plan);
  if (leadFormBlock) turnParts.push(leadFormBlock);

  return {
    stable: stableParts.join("\n\n"),
    convStable: convParts.join("\n\n"),
    volatile: turnParts.join("\n\n"),
  };
}

/**
 * The whole prompt as one string — the original contract, kept because every
 * caller and test reads it, and the shape the uncached path and the retry streams
 * still send.
 *
 * ⚠️ EVERY PIECE, IN THE ORDER chatStreamUnified SENDS THEM. This joined string and the
 * split message list are two renderings of ONE prompt, and they have to agree or the
 * retry stream answers a different question than the turn it is retrying. Adding a piece
 * to buildSimplePromptParts means adding it here — destructuring only the pieces you
 * remember silently DROPS the rest, which is exactly what happened to `convStable` the
 * moment it was introduced: the active product and shared images vanished from the
 * uncached path with nothing failing except the tests that happened to read them.
 */
export function buildSimplePrompt(args = {}) {
  const { stable, convStable, volatile } = buildSimplePromptParts(args);
  return [stable, convStable, volatile].filter(Boolean).join("\n\n");
}
