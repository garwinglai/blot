/**
 * The owner's own ad images, asked for right after the budget, goal and product.
 *
 * ⚠️ OWNER CALL 2026-09-29: ONE-SHOT THE CAMPAIGN. The first creative question is whether they
 * already have ads to run. Images they attach (typed with #, or dropped in) are the ads; Blot
 * reads each one behind the scenes for what it argues and what kind of ad it is. If what they
 * shared matches what the budget reads, the campaign builds with no further question. If not,
 * one question settles the difference (see creativePlan), and "Have Blot generate" goes to
 * the angle picker.
 *
 * Scoped to one product, like every other campaign record. The tab texts are matched, never
 * read by a model: a tap is the one answer that must not depend on a model noticing it.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_OWN_ADS_KEY = "campaign_own_ads";
export const OWN_ADS_RECORD_VERSION = 1;

/** The count check's answers. Fill goes to the picker; keep and a drop go straight to the build. */
export const KEEP_CURRENT_TEXT = "Keep current";
export const FILL_REST_TEXT = "Have Blot generate the rest";
export const KEEP_AS_IS_TEXT = "Keep as is";
export const RECONCILE_TEXTS = Object.freeze([KEEP_CURRENT_TEXT, FILL_REST_TEXT, KEEP_AS_IS_TEXT]);

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");
export const saidExactly = (text, tab) => normalize(text) === normalize(tab);

/**
 * "No, I don't have any", in their own words. Deliberately narrow: anything else with no
 * picture attached is a question, and the step answers it instead of guessing.
 */
const NONE = /^(no|nope|none|nah|not yet|not really)\b|\b(don'?t|do not) have (any|one)|\bno (ads?|images?|pictures?|photos?)\b|^(just |please )?(generate|make|create) (them|it|some|the ads|for me)\b|\byou (make|generate|create|do) (them|it)\b/;
export const saidNoOwnAds = (text) => NONE.test(normalize(text));


export function readOwnAdsRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_OWN_ADS_KEY];
  if (!record || record.version !== OWN_ADS_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

export const ownAdsAsked = (record) => Boolean(record?.asked_at);
export const ownAdsAnswered = (record) => Boolean(record?.answer);

/**
 * What the owner provided, one item per ad: a picture to run as it is (own_ad), a picture or
 * Research ad to copy (reference, with `use`), or a picture described in words (describe).
 * Each item has a stable `key` (the asset id, "ref-<i>" or "desc-<n>"), which is what a drop
 * names. Records written before items existed hold `asset_ids`, read as ads run as they are.
 */
export const itemKey = (item) => item.source === "own_ad" || (item.source === "reference" && item.asset_id)
  ? item.asset_id
  : item.source === "reference" ? `ref-${item.reference_index}` : item.key || null;

/**
 * Pictures they shared that no ad uses yet. One already running as their own ad is placed, so
 * asking which ad it goes with makes no sense (dogfood 2026-10-30). Pure.
 */
export function unplacedShared(research, record) {
  const placed = new Set(ownAdItems(record).map((i) => i.asset_id).filter(Boolean));
  return (research?.sections?.creatives?.shared || []).filter((c) => !placed.has(c.asset_id));
}

export function ownAdItems(record) {
  if (record?.answer !== "shared") return [];
  const items = Array.isArray(record.items)
    ? record.items
    : (record.asset_ids || []).map((id) => ({ key: id, source: "own_ad", asset_id: id }));
  const dropped = new Set(record.reconcile?.dropped || []);
  return items.filter((i) => !dropped.has(i.key));
}

/** The asset ids of the pictures they are running as they are. */
export const ownAdIds = (record) => ownAdItems(record).filter((i) => i.source === "own_ad").map((i) => i.asset_id);

export async function persistOwnAdsAsked({ supabase, userId, conversationId, conversation, productId, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_OWN_ADS_KEY,
    mutate: (existing) => ({
      version: OWN_ADS_RECORD_VERSION, product_id: productId, asked_at: nowIso || new Date().toISOString(),
      answer: null, items: [], answered_at: null, reconcile: null, earlier_checked_at: existing?.earlier_checked_at || null,
    }),
  });
}

/**
 * Their answer. Items added later join the ones already provided (the same key replaces its
 * earlier reading) and reopen the count check, since the count it asked about has changed.
 *
 * `fromEarlier` marks items read out of the conversation before the question was ever put:
 * the owner provided them in their own time, so the question is skipped and the count step
 * is where Blot says back what it found (owner call 2026-09-29).
 */
export async function persistOwnAdsAnswer({ supabase, userId, conversationId, conversation, productId, answer, items = [], fromEarlier = false, nowIso }) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_OWN_ADS_KEY,
    mutate: (existing) => {
      const prior = existing?.version === OWN_ADS_RECORD_VERSION ? existing : null;
      if (!prior && !productId) return null;
      const merged = new Map((answer === "shared" ? ownAdItemsRaw(prior) : []).map((i) => [i.key, i]));
      for (const i of items) merged.set(i.key, i);
      return {
        version: OWN_ADS_RECORD_VERSION,
        product_id: prior?.product_id || productId,
        asked_at: prior?.asked_at || at,
        from_earlier: fromEarlier || Boolean(prior?.from_earlier),
        answer,
        items: answer === "shared" ? [...merged.values()] : [],
        answered_at: at,
        reconcile: null,
      };
    },
  });
}

const ownAdItemsRaw = (record) => (record?.answer === "shared" ? ownAdItems({ ...record, reconcile: null }) : []);

/** Recorded when the conversation was read for earlier material and none was found. */
export async function persistEarlierChecked({ supabase, userId, conversationId, conversation, productId, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_OWN_ADS_KEY,
    mutate: (existing) => (existing?.version === OWN_ADS_RECORD_VERSION
      ? { ...existing, earlier_checked_at: nowIso || new Date().toISOString() }
      : { version: OWN_ADS_RECORD_VERSION, product_id: productId, asked_at: null, answer: null, items: [], reconcile: null, earlier_checked_at: nowIso || new Date().toISOString() }),
  });
}

export async function persistReconcileAsked({ supabase, userId, conversationId, conversation, ownCount, target, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_OWN_ADS_KEY,
    mutate: (existing) => (existing?.version === OWN_ADS_RECORD_VERSION
      ? { ...existing, reconcile: { asked_at: nowIso || new Date().toISOString(), own_count: ownCount, target, decision: null, dropped: [] } }
      : null),
  });
}

/** keep: run what they shared. fill: Blot makes the rest. dropped: the named ones leave. */
export async function persistReconcileDecision({ supabase, userId, conversationId, conversation, decision, dropped = [], ownCount = null, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_OWN_ADS_KEY,
    mutate: (existing) => (existing?.version === OWN_ADS_RECORD_VERSION
      ? { ...existing, reconcile: { ...(existing.reconcile || {}), ...(Number.isInteger(ownCount) ? { own_count: ownCount } : {}), decision, dropped, decided_at: nowIso || new Date().toISOString() } }
      : null),
  });
}
