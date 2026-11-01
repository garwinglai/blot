/**
 * Simplified Blot system prompt — the "bring the LLM back" spike.
 *
 * ONE prompt. No phase blocks, no [NEXT TOPIC], no [PENDING INTAKE CARD], no
 * gap-classifier output, no [ACTIVE PLAN] checklist. Just Blot's voice + the
 * user's real business context + whatever they @-mentioned + (if open) the
 * campaign they're looking at.
 *
 * Opens with BLOT_PROMPT (blotPrompt.js), who Blot is and how it works, in principles. A rule only
 * one tool needs lives on that tool's description, not here. [BUILDING A CAMPAIGN] adds the campaign
 * work on top when one has been asked for; the step it is on arrives at the tail.
 */

import { buildTodayLine } from "@/lib/ai/shared/voice";
import { BLOT_PROMPT } from "@/lib/ai/agents/blot/blotPrompt";
import { getPlanLeadDestination, getPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";
import { formatPriorKnowledge } from "@/services/analysis/formatPriorKnowledge";
import { renderPriorResearchBlock } from "@/lib/ads/research/priorResearch";
import { formatEligibility, renderFormatMenu } from "@/playbooks/formatSelectionPlaybook";
import { renderFormatCoverageBlock } from "@/lib/ads/creative/formatCoverage";
import { CAMPAIGN_BLOCK } from "@/lib/ads/campaignFlow/prompt/campaignBlock";
import { situationBlock } from "./situationBlocks";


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
      "- UNKNOWN — do their prices include tax? Break-even CPA is price × margin, and in a VAT/GST market the listed price includes tax that is not theirs to keep, which makes that ceiling too generous by roughly the tax rate. ASK the first time economics actually matter (break-even, target CPA, a profitability call): do their listed prices include VAT, and at what rate. One line, in passing — not a form. Until they answer, break-even is figured on the full listed price, so flag that it may be optimistic rather than stating it flat. On their answer, call save_fact with action market.",
    );
  }
  if (market.needsLanguageAsk && market.suggestedLanguage) {
    lines.push(
      `- UNKNOWN — what language should the ads be in? They target ${market.country}, so ${market.suggestedLanguage.name} is the likely answer, but plenty of brands there advertise in English. ASK before generating creative, and also whenever they ask you for an ad in chat: "should I write these in ${market.suggestedLanguage.name}?" On their answer, call save_fact with action market — including when they say keep it English, which is an answer, not a skip.`,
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
// makes single images and (behind its switch) carousels; video is coming soon, so
// a clip only ever comes from the user.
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
// Blot gathers inputs before calling meta_setup with action lead_form.
function buildLeadFormBlock(plan) {
  if (!plan) return "";
  const objective = plan.objective || plan.campaign?.objective;
  const isLeads = objective === "OUTCOME_LEADS" || objective === "LEADS";
  if (!isLeads || getPlanLeadDestination(plan) !== "INSTANT_FORM") return "";

  const spec = getPlanLeadFormSpec(plan);
  if (spec && spec.privacyPolicyUrl) {
    return `\n[INSTANT FORM] This leads campaign has its Instant Form set up (${spec.name || "saved form"}). It runs in-ad — no landing page needed. Meta creates the form automatically at launch. If the user wants to change the questions or privacy policy, they edit it from the campaign's Creatives step. Only call meta_setup with action lead_form again if they want to redo it.`;
  }
  return `\n[INSTANT FORM] This leads campaign uses a Meta Instant Form (a native in-ad form — no landing page) and isn't set up yet. The normal way to finish it is in the Creatives tab: click Edit on the form under Destination, add the privacy policy link (Meta mandates one), tweak the questions, and see a live preview — that saves the form onto the plan (Meta creates it at launch). Point them there. Only use meta_setup with action lead_form here in chat if they'd rather set it up by chatting — in which case get the privacy policy URL + the questions first. Don't invent a privacy policy URL.`;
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
  // Which formats the active product has already been tested in (readFormatCoverage).
  // Null when there is no active product or the read failed — the block is then
  // omitted rather than claiming nothing was tested.
  formatCoverage = null,
  // A campaign step is open (inCampaignFlow). See the blocks it holds back below.
  inCampaignFlow = false,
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
  // ONE BLOT (oneBlot.js): in plain chat, Blot's own job and the business's facts, in place of the
  // ideas-tool fork. Null on every other turn.
  oneBlot = null,
  // [THE PRODUCT] for a One Blot turn (oneBlot/productBlock.js): the product its ideas are for, or
  // the instruction to ask which one first. Per conversation, so it rides with the active product.
  oneBlotProduct = null,
  // What is on screen: "live" | "draft" | "building" | "chat" (situationBlocks.js), and whether one
  // ad is open in the editor. [THIS PLAN]: the draft's ads by number (renderThisPlan), per turn.
  situation = "chat",
  adFocused = false,
  thisPlan = null,
} = {}) {
  const parts = [BLOT_PROMPT];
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
  // ⚠️ ONE SITUATION BLOCK, PICKED BY CODE FROM WHAT IS ON SCREEN (step 5, 2026-10-31): a live
  // campaign, else a draft, else a campaign being set up, else plain chat. Mode blocks used to stack
  // (ad scope, managing, copilot, add-an-ad-set, add-an-ad, gather, analyst) and argue with each other.
  parts.push(
    buildTodayLine(timeZone),
    situationBlock({ situation, oneBlot, campaignBlock: CAMPAIGN_BLOCK, manual: planIsManual, adFocused }),
  );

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
  if (situation === "chat" && oneBlotProduct) convParts.push(`\n${oneBlotProduct}`);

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
  // Not in plain chat: it is not tied to past campaigns yet (owner call 2026-10-31, ANGLES_FROM_FACTS).
  if (priorKnowledge && situation !== "chat" && mode !== "analyze" && !inCampaignFlow) {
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
  // Only with a plan in scope: in plain chat a picture is the only thing that can be made, so the
  // menu and the history behind it were text about a choice nobody had (step 2, 2026-10-31).
  if (plan && mode !== "analyze" && !inCampaignFlow) {
    convParts.push(buildFormatBlock(sharedImages));
    // What this product has ALREADY been tested in, right after the menu of what
    // can be built. The menu without the history is how every campaign ended up
    // static: Blot could see its options but not that it had already spent three
    // ads on the same one. Facts only — the pick stays the model's.
    const coverageBlock = renderFormatCoverageBlock(formatCoverage, activeProduct?.title || activeProduct?.name || null);
    if (coverageBlock) convParts.push(coverageBlock);
  }

  // ── Per-turn, and only what genuinely is ──

  // The draft's ads by number, the one open in the editor marked. Per turn: the open ad moves.
  if (thisPlan) turnParts.push(thisPlan);
  // Live campaign numbers, re-read from Meta every turn.
  if (hasCampaignContext && campaignContext) turnParts.push(campaignContext);
  // Per-turn directives + context the route assembled: notification / action / focused-recommendation
  // handoffs, picker selections, multi-action, web-search results, product context. Placed after the
  // campaign data so the imperatives are grounded in — and read right after — the numbers above.
  if (knowledgeBlocks) turnParts.push(knowledgeBlocks);
  const mentionsBlock = buildMentionsBlock(mentions);
  if (mentionsBlock) turnParts.push(mentionsBlock);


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
