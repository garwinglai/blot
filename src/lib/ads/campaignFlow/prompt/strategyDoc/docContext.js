/**
 * What every section of the strategy document is drawn from: the strategy on record, the
 * numbers worked out for it, and the research it was written from. Read fresh each time a
 * section renders, so a strategy saved earlier in the same turn is the one shown. Pure.
 */
import { currentStrategy, readStrategyRecord } from "../../strategy/strategyRecord";
import { readResearch } from "../../research/researchRecord";
import { resultNoun } from "../../research/economicsSection";
import { host, moneyIn } from "./docFormat";

export function strategyDocContext(conversation, { productId = null, sharedImages = [] } = {}) {
  const version = currentStrategy(readStrategyRecord(conversation, { productId }));
  if (!version?.strategy) return null;
  const research = readResearch(conversation, { productId });
  const sections = research?.sections || {};
  const strategy = version.strategy;
  const currency = research?.intake?.currency || "USD";
  return {
    strategy,
    math: version.math || {},
    sections,
    money: moneyIn(currency),
    noun: resultNoun(strategy.objective),
    option: (sections.economics?.options || []).find((o) => o.objective === strategy.objective) || null,
    site: host(sections.page?.url || sections.product?.url),
    sharedImages: sharedImages || [],
  };
}
