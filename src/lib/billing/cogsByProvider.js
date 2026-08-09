/**
 * Roll the credit ledger up into "what we think we owe each provider this month".
 *
 * This exists to be CHECKED, not trusted. Every `est_cost_usd` in the ledger is
 * our own arithmetic — tokens times a price table we maintain by hand. If a
 * provider changes a price, the table keeps confidently billing the old one and
 * nothing anywhere complains. The only way to know is to put our number next to
 * the real invoice and look.
 *
 * Grouping is by WHO INVOICES US, not by whose model it is: GPT-5.2 is OpenAI's
 * model billed by OpenRouter, so it belongs in the OpenRouter column or the diff
 * against an OpenRouter bill won't line up.
 */

import { MODELS } from "@/lib/ai/core/modelRegistry";
import { SCRAPE_MODEL_SLUG, WEB_SEARCH_MODEL_SLUG } from "./creditConfig";

/** Prefix of every Firecrawl ledger slug. Checked BEFORE the Fal fallback — see below. */
const FIRECRAWL_PREFIX = `${SCRAPE_MODEL_SLUG.split("/")[0]}/`;
/** Prefix of every Tavily ledger slug. Same ordering requirement as Firecrawl. */
const TAVILY_PREFIX = `${WEB_SEARCH_MODEL_SLUG.split("/")[0]}/`;

/**
 * Which provider bills us for this ledger row's `model`.
 *
 * The column holds four kinds of string: an LLM registry key ("claude-opus"), a
 * Fal slug ("fal-ai/veo3.1/image-to-video"), a Firecrawl scrape slug
 * ("firecrawl/scrape"), or a Tavily search slug ("tavily/search"). Anything we
 * cannot place lands in "Unknown" rather than being silently dropped — an
 * unattributed cost is exactly the thing this page exists to surface.
 *
 * ORDER MATTERS. The Fal rule below is "has a slash", which the Firecrawl and
 * Tavily slugs also satisfy — so both must be claimed first or their spend would
 * be filed under Fal and the Fal diff against the real invoice would never close.
 */
export function billingProviderFor(model) {
  if (!model) return "Unknown";
  const known = MODELS[model]?.billedBy;
  if (known) return known;
  if (model.startsWith(FIRECRAWL_PREFIX)) return "Firecrawl";
  if (model.startsWith(TAVILY_PREFIX)) return "Tavily";
  // Fal slugs are the only other thing written to this column. They are vendor
  // paths ("fal-ai/…", "bytedance/…") — never bare registry keys.
  if (model.includes("/")) return "Fal";
  return "Unknown";
}

/** YYYY-MM in UTC. Invoices are monthly, so the bucket has to be too. */
const monthOf = (iso) => (iso || "").slice(0, 7) || "unknown";

/**
 * @param {Array} rows credit_ledger debit rows: { created_at, model, est_cost_usd, metadata }
 * @returns {{ months: Array, providers: string[], grandTotal: number }}
 *   months: [{ month, byProvider: {name: {cost, calls, estimatedCost, estimatedCalls}}, total }]
 *   newest first, so the current month reads first.
 */
export function rollUpCogs(rows = []) {
  const months = new Map();
  const providers = new Set();

  for (const r of rows) {
    const month = monthOf(r.created_at);
    const provider = billingProviderFor(r.model);
    providers.add(provider);

    const m = months.get(month) || { month, byProvider: {}, total: 0 };
    const p = (m.byProvider[provider] ||= {
      cost: 0, calls: 0, estimatedCost: 0, estimatedCalls: 0,
    });

    const cost = Number(r.est_cost_usd || 0);
    p.cost += cost;
    p.calls += 1;
    m.total += cost;

    // Rows we could not measure are the least trustworthy part of the total —
    // they were priced from a character estimate, not from provider usage. Worth
    // seeing separately, because a big estimated share explains a big diff.
    if (r.metadata?.measured === false) {
      p.estimatedCost += cost;
      p.estimatedCalls += 1;
    }

    months.set(month, m);
  }

  return {
    months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month)),
    providers: [...providers].sort(),
    grandTotal: [...months.values()].reduce((t, m) => t + m.total, 0),
  };
}
