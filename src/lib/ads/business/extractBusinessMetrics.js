/**
 * Extract AOV and margin from user text for business_profile metadata.
 * Used to capture metrics from chat so break-even can be computed.
 */

/** @typedef {{ AOV?: number; grossMarginPercent?: number }} ExtractedMetrics */

/**
 * Extract AOV (dollars) and gross margin (%) from text.
 * Returns values in storage format: AOV in cents, margin 0–100.
 * @param {string} text - User message or concatenated history
 * @returns {ExtractedMetrics}
 */
export function extractBusinessMetricsFromText(text) {
  if (!text || typeof text !== "string") return {};
  const normalized = text.replace(/\s+/g, " ").toLowerCase();
  const result = /** @type {ExtractedMetrics} */ ({});

  // AOV: "aov is $80", "aov of 80", "average order value $80", "aov: 80"
  const aovMatch = normalized.match(
    /(?:aov|average\s*order\s*value)\s*(?:is|of|:)?\s*\$?\s*(\d+(?:\.\d+)?)/i
  );
  if (aovMatch) {
    const dollars = parseFloat(aovMatch[1]);
    if (!Number.isNaN(dollars) && dollars > 0) result.AOV = Math.round(dollars * 100);
  }

  // Margin: "margin is 40%", "margin of 40%", "40% margin", "gross margin 40"
  const marginMatch =
    normalized.match(/(?:margin|gross\s*margin)\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)\s*%?/i) ||
    normalized.match(/(\d+(?:\.\d+)?)\s*%\s*(?:margin|gross\s*margin)/i);
  if (marginMatch) {
    const pct = parseFloat(marginMatch[1]);
    if (!Number.isNaN(pct) && pct >= 0 && pct <= 100) result.grossMarginPercent = pct;
  }

  return result;
}

/** @typedef {"fresh" | "lookalike"} AudienceType */

/**
 * Extract audience type from user reply to "Fresh vs Lookalike" question.
 * @param {string} text - User message
 * @returns {AudienceType | null}
 */
export function extractAudienceTypeFromText(text) {
  if (!text || typeof text !== "string") return null;
  const normalized = text.replace(/\s+/g, " ").toLowerCase().trim();
  if (normalized.length > 100) return null; // Likely not a simple choice
  if (
    /^(1|fresh|option\s*1|never\s*run|start\s*fresh|first\s*option|a)\s*\.?$/i.test(normalized) ||
    /\bfresh\b|\bnever\s*run\b|\bstart\s*fresh\b|\bfirst\s*time\b/i.test(normalized)
  ) {
    return "fresh";
  }
  if (
    /^(2|lookalike|ll|lal|option\s*2|have\s*audiences|second\s*option|b)\s*\.?$/i.test(normalized) ||
    /\blookalike\b|\blook.?alike\b|\bhave\s*(lookalike|ll|lal)\b|\bexisting\s*audiences?\b/i.test(normalized)
  ) {
    return "lookalike";
  }
  return null;
}

/**
 * Extract budget confirmation (yes/no) from user reply to "Continue with this budget?" question.
 * @param {string} text - User message
 * @returns {"yes" | "no" | null}
 */
export function extractBudgetConfirmFromText(text) {
  if (!text || typeof text !== "string") return null;
  const normalized = text.replace(/\s+/g, " ").toLowerCase().trim();
  if (normalized.length > 80) return null;
  if (
    /^(yes|yep|yeah|yup|continue|sure|ok|okay|proceed|go ahead|do it)\s*\.?$/i.test(normalized) ||
    /\byes\b|continue\s+with|keep\s+it|use\s+it|that\s+works/i.test(normalized)
  ) {
    return "yes";
  }
  if (
    /^(no|nope|nah)\s*\.?$/i.test(normalized) ||
    /\bno\b|suggestions?|alternatives?|increase|higher|different\s*budget/i.test(normalized)
  ) {
    return "no";
  }
  return null;
}

/** Meta objective keywords → canonical value */
const OBJECTIVE_MAP = {
  leads: "OUTCOME_LEADS",
  lead: "OUTCOME_LEADS",
  traffic: "OUTCOME_TRAFFIC",
  sales: "OUTCOME_SALES",
  conversions: "OUTCOME_SALES",
  conversion: "OUTCOME_SALES",
  engagement: "OUTCOME_ENGAGEMENT",
  awareness: "OUTCOME_AWARENESS",
};

/** @typedef {{ amountCents: number, period: "daily" | "weekly" | "monthly" | "lifetime" | "ambiguous" }} BudgetExtraction */

/**
 * Convert budget to daily cents for Meta (daily or total).
 * Weekly/monthly are spread across days; total needs caller to provide duration.
 *
 * @param {number} amountCents - Amount in cents
 * @param {"daily"|"weekly"|"monthly"|"lifetime"} period
 * @returns {number | null} Daily budget in cents, or null for total (use duration)
 */
export function toDailyBudgetCents(amountCents, period) {
  if (!amountCents || amountCents <= 0) return null;
  switch (period) {
    case "daily":
      return amountCents;
    case "weekly":
      return Math.round(amountCents / 7);
    case "monthly":
      return Math.round(amountCents / 30);
    case "lifetime":
    case "total":
      return null;
    default:
      return null;
  }
}

/**
 * Extract budget with period from user text.
 * Returns period "ambiguous" when amount is clear but daily vs total is not
 * (e.g. "I have $20", "$20", "create ads with $50").
 *
 * @param {string} text - User message or concatenated history
 * @returns {BudgetExtraction | null}
 */
export function extractBudgetWithPeriod(text) {
  if (!text || typeof text !== "string") return null;
  const normalized = text.replace(/\s+/g, " ");
  const parseNum = (match) => {
    const num = parseFloat(match[1].replace(/,/g, ""));
    return !Number.isNaN(num) && num > 0 ? Math.round(num * 100) : null;
  };

  // Daily: $50/day, $50 per day — explicit
  const dailyMatch =
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:\/day|per\s*day|a\s*day|daily)\b/i) ||
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)\s*(?:\/day|per\s*day|a\s*day|daily)/i);
  if (dailyMatch) {
    const cents = parseNum(dailyMatch);
    if (cents) return { amountCents: cents, period: "daily" };
  }

  // Weekly: $100/week, $100 per week — explicit
  const weeklyMatch =
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:\/week|per\s*week|a\s*week|weekly)\b/i) ||
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)\s*(?:\/week|per\s*week|a\s*week|weekly)/i);
  if (weeklyMatch) {
    const cents = parseNum(weeklyMatch);
    if (cents) return { amountCents: cents, period: "weekly" };
  }

  // Monthly: $100/month, $100 per month — explicit
  const monthlyMatch =
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:\/month|per\s*month|a\s*month|monthly)\b/i) ||
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)\s*(?:\/month|per\s*month|a\s*month|monthly)/i);
  if (monthlyMatch) {
    const cents = parseNum(monthlyMatch);
    if (cents) return { amountCents: cents, period: "monthly" };
  }

  // Total: $500 total, $500 over 2 weeks — explicit. Do NOT treat "$X for ads" as total (ambiguous).
  const totalMatch =
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:total|lifetime|\bover\b)\b/i) ||
    normalized.match(/(?:budget|spend|spending|total)\s*(?:is|of|:)?\s*\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i) ||
    normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollar)?\s*budget\b/i);
  if (totalMatch) {
    const cents = parseNum(totalMatch);
    if (cents) return { amountCents: cents, period: "lifetime" };
  }

  // Confirmation reply: infer period from user's shorthand (amount from previous msg in concatenated string)
  const dailyKeywords = /\b(day|daily|per\s*day|\/day|a\s*day|each\s*day|first|option\s*1|option\s*one|the\s*first)\b/i;
  const weeklyKeywords = /\b(week|weekly|per\s*week|\/week|a\s*week|each\s*week|second|option\s*2|option\s*two|the\s*second)\b/i;
  const monthlyKeywords = /\b(month|monthly|per\s*month|\/month|a\s*month|each\s*month|third|option\s*3|option\s*three|the\s*third)\b/i;
  const totalKeywords = /\b(total|lifetime|whole|full\s*amount|fourth|option\s*4|option\s*four|the\s*fourth)\b/i;
  const hasDaily = dailyKeywords.test(normalized);
  const hasWeekly = weeklyKeywords.test(normalized);
  const hasMonthly = monthlyKeywords.test(normalized);
  const hasTotal = totalKeywords.test(normalized);
  if (hasDaily || hasWeekly || hasMonthly || hasTotal) {
    const amt = normalized.match(/\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/);
    if (amt) {
      const cents = parseNum(amt);
      if (cents) {
        if (hasTotal) return { amountCents: cents, period: "lifetime" };
        if (hasMonthly) return { amountCents: cents, period: "monthly" };
        if (hasWeekly) return { amountCents: cents, period: "weekly" };
        if (hasDaily) return { amountCents: cents, period: "daily" };
      }
    }
  }

  // Ambiguous: "I have $20", "$20", "$20 for ads", "create ads with $50" — no period specified
  const ambiguousPatterns = [
    /\b(?:have|got|have\s+a)\s+\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)?(?:\s+for\s+ads?)?\b/i,
    /\b(?:create|run|launch|test)\s+ads?\s+(?:with|at)\s+\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)/i,
    /\bads?\s+(?:with|at|for)\s+\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)?/i,
    /\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)?\s*(?:for|to)\s*(?:ads|campaign|run)\b/i,
    /\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*[,.]\s*[^.]*\b(?:run|create|launch|test)\s+ads/i,
    /\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:dollars?|usd)?\.?\s*$/i,
  ];
  for (const re of ambiguousPatterns) {
    const m = normalized.match(re);
    if (m && (re === ambiguousPatterns[ambiguousPatterns.length - 1] ? normalized.length < 80 : true)) {
      const cents = parseNum(m);
      if (cents) return { amountCents: cents, period: "ambiguous" };
    }
  }
  return null;
}

/**
 * Extract budget (cents) from user text. Backward-compat: returns daily-equivalent
 * cents when period is daily/weekly/monthly; returns raw cents for total; null when ambiguous.
 *
 * @param {string} text - User message or concatenated history
 * @returns {number | null} Budget in cents (daily equiv for daily/weekly/monthly), or null
 */
export function extractBudgetFromText(text) {
  const extracted = extractBudgetWithPeriod(text);
  if (!extracted) return null;
  if (extracted.period === "ambiguous") return null;
  const daily = toDailyBudgetCents(extracted.amountCents, extracted.period);
  return daily ?? extracted.amountCents;
}

/**
 * Extract campaign objective from user text.
 * Handles: "sales", "leads", "traffic", "make sales for me", "$100/day make sales", "I want leads"
 * @param {string} text - User message
 * @returns {string | null} Meta objective (e.g. OUTCOME_LEADS) or null
 */
export function extractObjectiveFromText(text) {
  if (!text || typeof text !== "string") return null;
  const normalized = text.replace(/\s+/g, " ").toLowerCase();
  // Direct keywords (leads, sales, traffic, etc.)
  for (const [key, val] of Object.entries(OBJECTIVE_MAP)) {
    if (new RegExp(`\\b${key}\\b`).test(normalized)) return val;
  }
  // Phrasal patterns: "make/generate/drive/get sales", "for sales", "to get leads"
  if (/\b(make|generate|drive|get|want|need|run)\s*(me\s*)?(more\s*)?(sales|leads|traffic)\b/.test(normalized)) {
    if (/\bsales\b|\bconversion\b/) return "OUTCOME_SALES";
    if (/\bleads\b/) return "OUTCOME_LEADS";
    if (/\btraffic\b/) return "OUTCOME_TRAFFIC";
  }
  if (/\b(for|to)\s+(?:get|drive|generate)\s+(sales|leads|traffic)\b/.test(normalized)) {
    if (/\bsales\b/) return "OUTCOME_SALES";
    if (/\bleads\b/) return "OUTCOME_LEADS";
    if (/\btraffic\b/) return "OUTCOME_TRAFFIC";
  }
  if (/\b(?:for|to)\s+(sales|leads|traffic)\b/.test(normalized)) {
    if (/\bsales\b/) return "OUTCOME_SALES";
    if (/\bleads\b/) return "OUTCOME_LEADS";
    if (/\btraffic\b/) return "OUTCOME_TRAFFIC";
  }
  return null;
}

/**
 * Extract "I have no images" from user reply to product images question.
 * @param {string} text - User message
 * @returns {boolean}
 */
export function extractHasNoImagesFromText(text) {
  if (!text || typeof text !== "string") return false;
  const normalized = text.replace(/\s+/g, " ").toLowerCase().trim();
  if (normalized.length > 80) return false;
  return (
    /^(no\s*images?|i\s*don't\s*have|i\s*do\s*not\s*have|none|no\s*product\s*images?)\b/i.test(normalized) ||
    /\bno\s*(product\s*)?images?\b|\bi\s*have\s*no\s*(product\s*)?images?\b|\bno\s*product\s*photos?\b/i.test(normalized)
  );
}
