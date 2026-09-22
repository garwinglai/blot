/**
 * The ads the owner agreed, on the conversation — what the plan is then built around.
 *
 * Tool results do not reach the next turn, so the ads Blot put up have to live here or
 * the turn that hears "looks good" has no idea what was agreed to. Versioned like the
 * strategy: a change is a new version, never a patch to one ad, so "Ad 2" means the same
 * ad to the owner, to the build and to the pictures. Scoped to one product.
 */
import { mergeConversationKey } from "../mergeConversationKey";

/**
 * The words on the button that approves the ads, and therefore how a tap is recognised
 * (ownerSaidGo reads the label off the offered link). Lives here rather than with the
 * tool that prints it: the flow needs it to close the step, and reaching into a chat tool
 * for a string is the wrong direction. Change it freely — old buttons still count.
 */
export const ANGLES_GO_LABEL = "Approve these ads and build the campaign";

export const CAMPAIGN_ANGLES_KEY = "campaign_angles";
export const ANGLES_RECORD_VERSION = 1;
const KEEP_VERSIONS = 5;

export function readAnglesRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_ANGLES_KEY];
  if (!record || record.version !== ANGLES_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

export function currentAngles(record) {
  if (!record?.versions?.length) return null;
  return record.versions.find((v) => v.n === record.current) || record.versions.at(-1);
}

/** The ads as agreed, or [] while nothing is settled. */
export function agreedAds(record) {
  return anglesAgreed(record) ? currentAngles(record)?.ads || [] : [];
}

/**
 * ⚠️ AGREED MEANS AGREED TO *THIS* VERSION. A revision after their go reopens the step,
 * exactly as the strategy's agreement used to work: the owner said yes to ads that have
 * since been rewritten, and building those would be building something they never read.
 */
export const anglesAgreed = (record) => Boolean(record?.agreed_at && record.agreed_version === record.current);

/**
 * The set's centre of gravity, from the ads themselves — what most of this buyer already
 * knows. The strategy carries the same field, but it is written AFTER the ads now, so for
 * the whole creative step this is the only place the shot menu can read it from. Pure.
 */
export function setAwareness(record) {
  const ads = currentAngles(record)?.ads || [];
  const counts = new Map();
  for (const ad of ads) {
    if (ad?.awareness) counts.set(ad.awareness, (counts.get(ad.awareness) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

/** What the owner asked THIS ad's picture to show, by position. Pure. */
export function pictureDirections(record) {
  return (currentAngles(record)?.ads || []).reduce((out, ad, i) => {
    const said = typeof ad?.picture_direction === "string" ? ad.picture_direction.trim() : "";
    if (said) out[i] = said;
    return out;
  }, {});
}

/**
 * The drafted picture for each ad, by position: the words going on it and the prompt that
 * will make it. Stored on the version so the turn that builds uses the exact instruction
 * the owner read, and so a revision can reuse the drafts for the ads it did not change.
 */
export function creativeDrafts(record) {
  return currentAngles(record)?.drafts || {};
}

export async function persistAnglesVersion({
  supabase, userId, conversationId, conversation, productId, ads, drafts = {}, opening = null, overCeilingReason = null, changeSummary = null, nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_ANGLES_KEY,
    mutate: (existing) => {
      const prior = existing?.version === ANGLES_RECORD_VERSION && existing.product_id === productId ? existing : null;
      const n = (prior?.current || 0) + 1;
      return {
        version: ANGLES_RECORD_VERSION,
        product_id: productId,
        current: n,
        versions: [...(prior?.versions || []), { n, at, ads, drafts, opening, over_ceiling_reason: overCeilingReason, change_summary: changeSummary }].slice(-KEEP_VERSIONS),
        agreed_at: null,
        agreed_version: null,
        agreed_owner_said: null,
      };
    },
  });
}

/** The owner said go on the current version. */
export async function markAnglesAgreed({ supabase, userId, conversationId, conversation, ownerSaid, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_ANGLES_KEY,
    mutate: (existing) => (existing?.version === ANGLES_RECORD_VERSION && existing.current
      ? { ...existing, agreed_at: nowIso || new Date().toISOString(), agreed_version: existing.current, agreed_owner_said: ownerSaid || null }
      : null),
  });
}
