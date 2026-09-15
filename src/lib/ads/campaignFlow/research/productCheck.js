/**
 * The product step: its details, asked on their own right after budget and goal.
 *
 * Price, margin, what kind of product it is, and the page the ads send people to (for a lead
 * campaign without one, whether leads go to an Instant Form instead). Research reads all of
 * them, so they are settled first, and research runs once they are or once the owner goes
 * ahead without them. The questions research raises come after, in their own message.
 * Saved on the conversation like the research, scoped to one product.
 */
import { mergeConversationKey } from "../mergeConversationKey";
import { keepsContinuedWithout } from "./researchRecord";
import { buildProductSection } from "./productSection";
import { leadsLikelyFor } from "./economicsSection";
import { deriveGaps, PRODUCT_GAP_IDS } from "./gaps";

export const PRODUCT_CHECK_KEY = "campaign_product_check";

/** What the product record is missing for this campaign, as gaps. Pure. */
export function deriveProductGaps(row, intake = {}) {
  if (!row) return [];
  const product = buildProductSection(row, { currency: intake.currency });
  const leads = leadsLikelyFor({ objective: intake.objective, productType: row.product_type, goal: intake.goal });
  const sections = { product, page: { url: product.url }, economics: { leads_likely: leads } };
  return deriveGaps(sections, { intake }).gaps.filter((g) => PRODUCT_GAP_IDS.includes(g.id));
}

export function readProductCheck(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[PRODUCT_CHECK_KEY];
  if (!record || typeof record !== "object") return null;
  return productId && record.product_id !== productId ? null : record;
}

/** Details still missing that the owner hasn't gone ahead without. */
export const productCheckOpen = (record) => Boolean(record?.gaps?.length) && !record?.continued_without_at;

export async function persistProductCheck({ supabase, userId, conversationId, conversation, productId, intake, gaps, wentAhead = false, nowIso }) {
  const at = nowIso || new Date().toISOString();
  let record = { product_id: productId, intake, gaps: gaps || [], checked_at: at, continued_without_at: wentAhead && gaps?.length ? at : null };
  await mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: PRODUCT_CHECK_KEY,
    mutate: (existing) => {
      record = { ...record, continued_without_at: record.continued_without_at || keepsContinuedWithout(existing, productId, gaps) };
      return record;
    },
  });
  return record;
}
