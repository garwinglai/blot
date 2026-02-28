/**
 * Intent router — orchestrates intent detection → knowledge injection → web search decisions.
 * Single entry point that replaces direct detectCampaignIntent() calls from route.js.
 */

import { detectCampaignIntent } from "./detectCampaignIntent";
import { getKnowledgeBlockForIntent } from "./knowledgeBlocks";

/** Temporal/dynamic signals that suggest web search would help. */
const TEMPORAL_PATTERNS = [
  /\bcurrent(ly)?\b/i,
  /\blatest\b/i,
  /\b202[4-9]\b/i,
  /\btrending\b/i,
  /\brecent(ly)?\b/i,
  /\bwhat'?s\s+working\s+now\b/i,
  /\bright\s+now\b/i,
  /\bthis\s+(year|quarter|month)\b/i,
];

/** Meta platform change patterns. */
const PLATFORM_CHANGE_PATTERNS = [
  /\bdid\s+meta\s+(?:change|update|announce|release|remove|add)\b/i,
  /\bmeta\s+(?:changes?|updates?|announcement|new\s+feature)\b/i,
  /\bfacebook\s+(?:changes?|updates?|algorithm)\b/i,
  /\bnew\s+(?:meta|facebook|instagram)\s+(?:feature|policy|rule|update)\b/i,
];

/**
 * Determine if web search should be triggered for this intent + content.
 * @param {string} intent
 * @param {string} content - Current user message
 * @returns {boolean}
 */
export function shouldTriggerWebSearch(intent, content) {
  // competitive_market always needs web search
  if (intent === "competitive_market") return true;

  // Temporal signals in any intent
  if (TEMPORAL_PATTERNS.some((p) => p.test(content))) return true;

  // Meta platform change questions
  if (PLATFORM_CHANGE_PATTERNS.some((p) => p.test(content))) return true;

  // general_marketing with specific industry questions
  if (intent === "general_marketing" && /\b(?:industry|niche|vertical|sector)\b/i.test(content)) {
    return true;
  }

  return false;
}

/**
 * Route intent — detect, get knowledge block, determine web search need.
 *
 * @param {Object} params
 * @param {string} params.content - Current user message
 * @param {string} [params.recentUserText] - Recent user messages concatenated
 * @param {number|null} [params.budgetCents]
 * @param {string|null} [params.objective]
 * @param {Object} [params.intakeState]
 * @param {Object} [params.conversationMetadata]
 * @returns {{ intent: string, knowledgeBlock: string|null, shouldWebSearch: boolean }}
 */
export function routeIntent({
  content,
  recentUserText,
  budgetCents,
  objective,
  intakeState,
  conversationMetadata,
}) {
  const intent = detectCampaignIntent({
    content,
    recentUserText,
    budgetCents,
    objective,
    intakeState,
    conversationMetadata,
  });

  const knowledgeBlock = getKnowledgeBlockForIntent(intent);
  const shouldWebSearch = shouldTriggerWebSearch(intent, content);

  return { intent, knowledgeBlock, shouldWebSearch };
}
