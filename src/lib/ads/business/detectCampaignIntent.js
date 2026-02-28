/**
 * Detect user intent for campaign creation flow.
 * Gates CAMPAIGN INTAKE: only inject when intent is clear; ask for clarification when soft.
 *
 * 10 intents — priority ordered:
 * intake flow → campaign_creation → discovery → performance_analysis →
 * budget_strategy → strategic_advice → competitive_market →
 * creative_direction → education → general_marketing → soft_campaign → none
 *
 * @typedef {"campaign_creation" | "soft_campaign" | "discovery" | "education" | "strategic_advice" | "competitive_market" | "creative_direction" | "budget_strategy" | "performance_analysis" | "general_marketing" | "none"} CampaignIntent
 */

/**
 * Detect campaign creation intent from user message and context.
 *
 * FIX: Uses `content` only for new intent patterns (prevents historical context contamination).
 * Uses `combinedText` (content + recentUserText) only for `isInIntakeFlow` check.
 *
 * @param {Object} params
 * @param {string} params.content - Current user message
 * @param {string} [params.recentUserText] - Recent user messages concatenated (for extraction context)
 * @param {number|null} [params.budgetCents] - Budget from extraction/metadata
 * @param {string|null} [params.objective] - Objective from extraction/metadata
 * @param {Object} [params.intakeState] - Has audienceType, productImages, hasNoImages, etc.
 * @param {Object} [params.conversationMetadata] - pending_product_selection, campaign_draft_id, etc.
 * @returns {CampaignIntent}
 */
export function detectCampaignIntent({
  content = "",
  recentUserText = "",
  budgetCents = null,
  objective = null,
  intakeState = {},
  conversationMetadata = {},
}) {
  // currentText: content only — used for intent classification (prevents contamination)
  const currentText = content.replace(/\s+/g, " ").toLowerCase().trim();
  // combinedText: content + recent — used ONLY for intake flow detection
  const combinedText = `${content} ${recentUserText}`.replace(/\s+/g, " ").toLowerCase().trim();

  const hasProductImages = Array.isArray(intakeState?.productImages) && intakeState.productImages.length > 0;

  // Hard lock: user is mid-interaction with a selection UI — can't pause.
  const isHardLocked =
    conversationMetadata?.pending_product_selection?.image_urls?.length > 0;

  // Soft lock: campaign funnel is in progress (budget set, audience selected, draft exists, etc.).
  // Falls back to campaign_creation only when no specific off-topic intent is detected,
  // allowing the funnel to pause for education/discovery/strategy questions.
  const isSoftLocked =
    isHardLocked ||
    intakeState?.audienceType ||
    hasProductImages ||
    intakeState?.hasNoImages ||
    conversationMetadata?.campaign_draft_id ||
    conversationMetadata?.last_proposed_campaign_draft ||
    (conversationMetadata?.funnel_state?.status === "active" && budgetCents > 0);

  if (isHardLocked) return "campaign_creation";

  // Only treat budget/objective as campaign signals when they appear in the CURRENT message.
  // Persisted values from earlier turns should not force campaign_creation on every message.
  const budgetInCurrentMsg = /\$\s*\d+/.test(currentText) || /\bbudget\b/.test(currentText);
  const objectiveInCurrentMsg = /\b(leads?|sales|traffic|conversions?|awareness|engagement)\b/i.test(currentText) && /\b(want|need|run|create|launch|use|switch|change|keep|go\s+with|objective)\b/i.test(currentText);
  const hasBudget = budgetInCurrentMsg;
  const hasObjective = objectiveInCurrentMsg;

  // ── Strong campaign patterns ──
  const strongPatterns = [
    /\b(?:run|create|launch|test|start|set\s*up|get)\s+(?:my\s*)?(?:ads?|advertising|campaigns?)\b/i,
    /\b(?:run|create|launch)\s+(?:a\s*)?campaign\b/i,
    /\b(?:want|need|ready)\s+to\s+(?:run|create|launch)\s+ads\b/i,
    /\bads?\s+(?:with|for)\s+\$\d+/i,
    /\$\d+\s*(?:,|\.)?\s*(?:to\s+)?(?:run|create|launch|test)\s+ads/i,
    /\b(?:run|create)\s+ads\s+for\s+me\b/i,
  ];

  // ── Soft campaign patterns ──
  const softPatterns = [
    /\b(?:thinking\s+about|interested\s+in|maybe|considering|looking\s+into)\s+(?:running\s+)?ads\b/i,
    /\bads?\s+(?:for\s+my\s+)?(?:business|product|brand)\b/i,
    /\b(?:want|need)\s+(?:ads|campaigns?|advertising)\b/i,
    /\bpromote\s+(?:my\s+)?(?:product|business|brand)\b/i,
    /\badvertise\s+(?:my\s+)?/i,
  ];

  // ── Discovery patterns ──
  const discoveryPatterns = [
    /\bwhat\s+(?:can\s+(?:you|blot)\s+)?do\b/i,
    /\bhow\s+(?:can\s+I\s+)?(?:use\s+)?blot\b/i,
    /\bhow\s+does\s+blot\s+work\b/i,
    /\bwhat(?:'s| is)\s+blot\b/i,
    /\bwhat\s+are\s+(?:your\s+)?(?:features|capabilities)\b/i,
    /\b(?:explain|tell\s+me)\s+(?:about\s+)?blot\b/i,
  ];

  // ── Education patterns ──
  const educationPatterns = [
    /\bfirst\s+time\s+(?:running\s+)?ads\b/i,
    /\b(?:new\s+to|never\s+run)\s+ads\b/i,
    /\bwhat\s+should\s+I\s+know\s+(?:about\s+)?(?:ads|meta|facebook)\b/i,
    /\bhow\s+do\s+(?:meta\s+)?ads\s+work\b/i,
    /\blearning\s+phase\b/i,
    /\b(?:basics|getting\s+started)\s+of\s+advertising\b/i,
    /\bwhat\s+(?:is|are)\s+(?:roas|cpa|ctr|cpm|cpc|frequency|impressions?|reach)\b/i,
    /\b(?:explain|define|what\s+does)\s+(?:roas|cpa|ctr|cpm|cpc|learning\s+phase|ad\s+set|campaign\s+objective)\b/i,
    /\bhow\s+(?:does|do)\s+(?:the\s+)?(?:auction|bidding|optimization|pixel|tracking)\s+work\b/i,
    /\bhow\s+to\s+read\s+(?:ad\s+)?(?:metrics|results|data)\b/i,
  ];

  // ── Performance analysis patterns ──
  const performancePatterns = [
    /\bhow\s+(?:are|is)\s+(?:my\s+)?(?:ads?|campaigns?|performance)\b/i,
    /\b(?:show|check|analyze|review)\s+(?:my\s+)?(?:ad\s+)?(?:performance|results|metrics|analytics)\b/i,
    /\b(?:what|how)\s+(?:are|is)\s+my\s+(?:ads?|campaigns?)\s+(?:doing|performing)\b/i,
  ];

  // ── Budget strategy patterns (new) ──
  const budgetStrategyPatterns = [
    /\bhow\s+much\s+should\s+I\s+spend\b/i,
    /\bwhat(?:'s| is)\s+(?:a\s+)?good\s+(?:ad\s+)?budget\b/i,
    /\bhow\s+(?:to|should\s+I)\s+(?:allocate|split|divide)\s+(?:my\s+)?budget\b/i,
    /\bhow\s+(?:to|do\s+I)\s+scale\s+(?:my\s+)?(?:ads?|budget|spend)\b/i,
    /\bwhen\s+(?:to|should\s+I)\s+(?:increase|raise|scale)\s+(?:my\s+)?(?:budget|spend)\b/i,
    /\bstarting\s+budget\s+(?:for|recommendation)\b/i,
    /\bbudget\s+(?:recommendation|advice|strategy|allocation|planning)\b/i,
    /\bhow\s+to\s+(?:set|determine|figure\s+out)\s+(?:my\s+)?(?:ad\s+)?budget\b/i,
  ];

  // ── Strategic advice patterns (new) ──
  const strategicAdvicePatterns = [
    /\bshould\s+I\s+(?:run|use|do|try|go\s+with)\s+(?:brand\s+)?(?:awareness|conversion|traffic|leads|sales|engagement)\b/i,
    /\b(?:which|what)\s+(?:objective|strategy|approach|campaign\s+type)\s+(?:should|is\s+best|works)\b/i,
    /\b(?:brand\s+)?awareness\s+(?:or|vs|versus)\s+conversion\b/i,
    /\bwhat\s+(?:type|kind)\s+of\s+(?:campaign|strategy|ads?)\s+should\s+I\b/i,
    /\bwhen\s+(?:to|should\s+I)\s+(?:switch|change)\s+(?:my\s+)?(?:objective|strategy)\b/i,
    /\b(?:marketing|ad|advertising)\s+strategy\s+(?:for|advice|help|recommendation)\b/i,
    /\bhow\s+(?:to|should\s+I)\s+(?:approach|plan|structure)\s+my\s+(?:marketing|ads?|campaigns?)\b/i,
  ];

  // ── Competitive/market patterns (new) ──
  const competitiveMarketPatterns = [
    /\bwhat(?:'s| is)\s+working\s+(?:in|for)\s+(?:my\s+)?(?:industry|niche|market|vertical)\b/i,
    /\b(?:competitor|competition)\s+(?:analysis|research|ads?)\b/i,
    /\b(?:average|typical|benchmark)\s+(?:cpm|cpa|cpc|roas|ctr)\s+(?:for|in)\b/i,
    /\b(?:industry|market)\s+(?:benchmarks?|trends?|data|average)\b/i,
    /\bwhat\s+(?:are|is)\s+(?:my\s+)?competitors?\s+doing\b/i,
    /\bhow\s+(?:does|do)\s+(?:my\s+)?(?:industry|niche|market)\s+(?:perform|compare)\b/i,
    /\b(?:current|latest|trending)\s+(?:ad\s+)?(?:trends?|strategies)\s+(?:in|for)\b/i,
    /\bwho\s+(?:are|is)\s+(?:my\s+)?(?:biggest|top|main|direct|largest)?\s*competitors?\b/i,
    /\b(?:my\s+)?competitors?\b.*\b(?:right\s+now|currently|lately)\b/i,
  ];

  // ── Creative direction patterns (new) ──
  const creativeDirectionPatterns = [
    /\bwhat\s+(?:kind|type)\s+of\s+(?:ads?|creatives?|content)\s+should\s+I\s+(?:make|create|use)\b/i,
    /\b(?:static|video|carousel|reels?)\s+(?:or|vs|versus)\s+(?:static|video|carousel|reels?)\b/i,
    /\bwhat\s+makes\s+(?:a\s+)?good\s+(?:ad|creative|hook)\b/i,
    /\b(?:creative|ad)\s+(?:ideas?|direction|inspiration|strategy|tips|advice|best\s+practices)\b/i,
    /\bhow\s+(?:to|should\s+I)\s+(?:make|create|write|design)\s+(?:good\s+)?(?:ads?|creatives?|hooks?|copy)\b/i,
    /\bwhat\s+(?:should|do)\s+(?:my\s+)?(?:ads?|creatives?)\s+look\s+like\b/i,
    /\b(?:hook|headline|copy)\s+(?:ideas?|tips|advice|structure|formula)\b/i,
  ];

  // ── General marketing patterns (new) ──
  const generalMarketingPatterns = [
    /\bhelp\s+(?:me\s+)?(?:with\s+)?(?:my\s+)?marketing\b/i,
    /\bmarketing\s+(?:advice|help|tips|guidance|plan)\b/i,
    /\bhow\s+(?:to|should\s+I)\s+(?:market|grow|promote)\b/i,
    /\b(?:digital|social\s+media|online)\s+marketing\s+(?:strategy|tips|advice)\b/i,
  ];

  // ── Pattern matching (use currentText for new intents, combinedText only for intake) ──
  const hasStrong = strongPatterns.some((p) => p.test(currentText));
  const hasDiscovery = discoveryPatterns.some((p) => p.test(currentText));
  const hasPerformance = performancePatterns.some((p) => p.test(currentText));
  const hasBudgetStrategy = budgetStrategyPatterns.some((p) => p.test(currentText));
  const hasStrategicAdvice = strategicAdvicePatterns.some((p) => p.test(currentText));
  const hasCompetitiveMarket = competitiveMarketPatterns.some((p) => p.test(currentText));
  const hasCreativeDirection = creativeDirectionPatterns.some((p) => p.test(currentText));
  const hasEducation = educationPatterns.some((p) => p.test(currentText));
  const hasGeneralMarketing = generalMarketingPatterns.some((p) => p.test(currentText));
  const hasSoft = softPatterns.some((p) => p.test(currentText));

  // ── Priority order ──
  if (hasBudget || hasObjective || hasStrong) return "campaign_creation";
  if (hasDiscovery) return "discovery";
  if (hasPerformance) return "performance_analysis";
  if (hasBudgetStrategy) return "budget_strategy";
  if (hasStrategicAdvice) return "strategic_advice";
  if (hasCompetitiveMarket) return "competitive_market";
  if (hasCreativeDirection) return "creative_direction";
  if (hasEducation) return "education";
  if (hasGeneralMarketing) return "general_marketing";
  if (hasSoft) return "soft_campaign";
  // Soft lock: funnel active with budget but no specific off-topic intent detected.
  // Default back to campaign_creation so the funnel continues when user sends generic messages.
  if (isSoftLocked) return "campaign_creation";
  return "none";
}
