/**
 * Detect user intent for campaign creation flow.
 * Gates CAMPAIGN INTAKE: only inject when intent is clear; ask for clarification when soft.
 *
 * @typedef {"campaign_creation" | "soft_campaign" | "discovery" | "education" | "none"} CampaignIntent
 */

/**
 * Detect campaign creation intent from user message and context.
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
  const text = `${content} ${recentUserText}`.replace(/\s+/g, " ").toLowerCase();
  const trimmed = text.trim();

  const hasProductImages = Array.isArray(intakeState?.productImages) && intakeState.productImages.length > 0;
  const isInIntakeFlow =
    intakeState?.audienceType ||
    hasProductImages ||
    intakeState?.hasNoImages ||
    conversationMetadata?.campaign_draft_id ||
    conversationMetadata?.last_proposed_campaign_draft ||
    conversationMetadata?.pending_product_selection?.image_urls?.length > 0;

  if (isInIntakeFlow) return "campaign_creation";

  const hasBudget = budgetCents != null && budgetCents > 0;
  const hasObjective = Boolean(objective);

  const strongPatterns = [
    /\b(?:run|create|launch|test|start|set\s*up|get)\s+(?:my\s*)?(?:ads?|advertising|campaigns?)\b/i,
    /\b(?:run|create|launch)\s+(?:a\s*)?campaign\b/i,
    /\b(?:want|need|ready)\s+to\s+(?:run|create|launch)\s+ads\b/i,
    /\bads?\s+(?:with|for)\s+\$\d+/i,
    /\$\d+\s*(?:,|\.)?\s*(?:to\s+)?(?:run|create|launch|test)\s+ads/i,
    /\b(?:run|create)\s+ads\s+for\s+me\b/i,
  ];

  const softPatterns = [
    /\b(?:thinking\s+about|interested\s+in|maybe|considering|looking\s+into)\s+(?:running\s+)?ads\b/i,
    /\bads?\s+(?:for\s+my\s+)?(?:business|product|brand)\b/i,
    /\b(?:want|need)\s+(?:ads|campaigns?|advertising)\b/i,
    /\bpromote\s+(?:my\s+)?(?:product|business|brand)\b/i,
    /\badvertise\s+(?:my\s+)?/i,
  ];

  const discoveryPatterns = [
    /\bwhat\s+(?:can\s+(?:you|blot)\s+)?do\b/i,
    /\bhow\s+(?:can\s+I\s+)?(?:use\s+)?blot\b/i,
    /\bhow\s+does\s+blot\s+work\b/i,
    /\bwhat(?:'s| is)\s+blot\b/i,
    /\bwhat\s+are\s+(?:your\s+)?(?:features|capabilities)\b/i,
    /\b(?:explain|tell\s+me)\s+(?:about\s+)?blot\b/i,
  ];

  const educationPatterns = [
    /\bfirst\s+time\s+(?:running\s+)?ads\b/i,
    /\b(?:new\s+to|never\s+run)\s+ads\b/i,
    /\bwhat\s+should\s+I\s+know\s+(?:about\s+)?(?:ads|meta|facebook)\b/i,
    /\bhow\s+do\s+(?:meta\s+)?ads\s+work\b/i,
    /\blearning\s+phase\b/i,
    /\b(?:basics|getting\s+started)\s+of\s+advertising\b/i,
  ];

  const hasStrong = strongPatterns.some((p) => p.test(trimmed));
  const hasDiscovery = discoveryPatterns.some((p) => p.test(trimmed));
  const hasEducation = educationPatterns.some((p) => p.test(trimmed));
  const hasSoft = softPatterns.some((p) => p.test(trimmed));

  if (hasBudget || hasObjective || hasStrong) return "campaign_creation";
  if (hasDiscovery) return "discovery";
  if (hasEducation) return "education";
  if (hasSoft) return "soft_campaign";
  return "none";
}
