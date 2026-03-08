/**
 * Agent intent detection — suggests agent switches based on message content.
 * Lightweight regex-based classification (runs client-side before send).
 */

const PLAN_PATTERNS = [
  /\b(?:plan|planning)\s+(?:a\s+)?(?:campaign|ads?|advertising|launch|strategy)\b/i,
  /\bhelp\s+me\s+plan\b/i,
  /\b(?:build|create|map)\s+(?:a\s+)?(?:campaign\s+)?(?:plan|roadmap|blueprint)\b/i,
  /\bwhat\s+should\s+my\s+campaign\s+(?:look\s+like|structure)\b/i,
  /\b(?:campaign|ad)\s+(?:plan|structure|testing\s+plan)\b/i,
  /\bplan\s+(?:out|my)\b/i,
  // Campaign creation intents — Plan Agent is the required first step
  /\b(?:run|create|launch|start|build)\s+(?:a\s+)?(?:campaign|ads?)\b/i,
  /\b(?:run|create|launch|start)\s+(?:some\s+)?ads?\b/i,
  /\bi\s+want\s+to\s+(?:run|create|launch|advertise|start)\b/i,
  /\bhelp\s+me\s+(?:run|create|launch|advertise)\b/i,
  /\bset\s+up\s+(?:a\s+)?campaign\b/i,
  /\bget\s+(?:my\s+)?ads?\s+(?:running|going|started|live)\b/i,
  // Strategy intents — Plan Agent handles strategic advice too
  /\bwhat\s+(?:strategy|approach)\s+should\b/i,
  /\bshould\s+I\s+(?:run|use|do|try|go\s+with)\s+(?:brand\s+)?(?:awareness|conversion|traffic|leads|sales)\b/i,
  /\b(?:awareness|conversion)\s+(?:or|vs|versus)\b/i,
  /\bhow\s+should\s+I\s+(?:allocate|split|structure|approach)\b/i,
  /\b(?:budget|audience|targeting|creative)\s+strategy\b/i,
  /\bstrategize\b/i,
  /\badvise\s+(?:me\s+)?on\b/i,
];

const ANALYST_PATTERNS = [
  /\bhow\s+(?:are|is)\s+(?:my\s+)?(?:ads?|campaigns?|performance)\b/i,
  /\b(?:analyze|review|check)\s+(?:my\s+)?(?:performance|metrics|results|data)\b/i,
  /\b(?:scale|kill|pause|optimize)\s+(?:my\s+)?(?:campaigns?|ads?)\b/i,
  /\bperformance\s+(?:report|summary|review|analysis)\b/i,
  /\b(?:what|which)\s+(?:campaigns?|ads?)\s+(?:should|are)\b/i,
  /\bwhat\s+should\s+I\s+(?:improve|change|cut|scale)\b/i,
  /\bbenchmarks?\b/i,
];

const BLOTTIE_PATTERNS = [
  /\b(?:edit|create|generate)\s+(?:an?\s+)?image\b/i,
  /\b(?:remove|change|add)\s+(?:the\s+)?(?:background|text|headline|hook)\b/i,
  /\bgo\s+live\b/i,
  /\bpush\s+(?:to\s+)?(?:meta|live)\b/i,
  /\bexecute\b/i,
];

/**
 * Check if a message expresses intent to plan/create a campaign.
 * Used server-side to gate intake questionnaire display.
 * @param {string} content - User message
 * @returns {boolean}
 */
export function isPlanningIntent(content) {
  if (!content?.trim()) return false;
  return PLAN_PATTERNS.some((p) => p.test(content));
}

/**
 * Detect if a different agent would be better for this message.
 * @param {string} content - User message
 * @param {string} currentAgent - Currently active agent
 * @returns {{ agentId: string, reason: string } | null}
 */
export function detectSuggestedAgent(content, currentAgent) {
  if (!content?.trim()) return null;

  const checks = [
    { id: "plan", patterns: PLAN_PATTERNS, reason: "Planner Blot handles strategy and campaign planning" },
    { id: "analyst", patterns: ANALYST_PATTERNS, reason: "Analyst Blot handles campaign performance" },
    { id: "blottie", patterns: BLOTTIE_PATTERNS, reason: "Agent Blot handles execution" },
  ];

  for (const { id, patterns, reason } of checks) {
    if (id === currentAgent) continue;
    if (patterns.some((p) => p.test(content))) {
      return { agentId: id, reason };
    }
  }

  return null;
}
