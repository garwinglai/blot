/**
 * The campaign strategy on the conversation: every version Blot proposed, and which
 * one the owner agreed to.
 *
 * One object, versioned. A change is a new version with its math recomputed, never a
 * patch to one field, so nothing can go stale underneath a decision. Version 2 of this
 * key; the per-field document that used to live here is ignored.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_STRATEGY_KEY = "campaign_strategy";
export const STRATEGY_RECORD_VERSION = 2;
const KEEP_VERSIONS = 5;

export function readStrategyRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_STRATEGY_KEY];
  if (!record || record.version !== STRATEGY_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

export function currentStrategy(record) {
  if (!record?.versions?.length) return null;
  return record.versions.find((v) => v.n === record.current) || record.versions.at(-1);
}

export const isAgreed = (record) => Boolean(record?.agreed_at && record.agreed_version === record.current);

export async function persistStrategyVersion({
  supabase, userId, conversationId, conversation, productId, strategy, math, warnings, nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_STRATEGY_KEY,
    mutate: (existing) => {
      const prior = existing?.version === STRATEGY_RECORD_VERSION && existing.product_id === productId ? existing : null;
      const n = (prior?.current || 0) + 1;
      return {
        version: STRATEGY_RECORD_VERSION,
        product_id: productId,
        current: n,
        versions: [...(prior?.versions || []), { n, at, strategy, math, warnings }].slice(-KEEP_VERSIONS),
        agreed_at: null,
        agreed_version: null,
        agreed_owner_said: null,
      };
    },
  });
}

/** The owner said go on the current version. */
export async function markStrategyAgreed({ supabase, userId, conversationId, conversation, ownerSaid, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_STRATEGY_KEY,
    mutate: (existing) => (existing?.version === STRATEGY_RECORD_VERSION && existing.current
      ? { ...existing, agreed_at: nowIso || new Date().toISOString(), agreed_version: existing.current, agreed_owner_said: ownerSaid || null }
      : null),
  });
}

/** build_campaign built the current version into this plan. */
export async function markStrategyBuilt({ supabase, userId, conversationId, conversation, planId, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_STRATEGY_KEY,
    mutate: (existing) => (existing?.version === STRATEGY_RECORD_VERSION && existing.current && planId
      ? { ...existing, built_plan_id: planId, built_at: nowIso || new Date().toISOString(), built_version: existing.current }
      : null),
  });
}
