/**
 * The owner's past Meta ad sets, plus the two reads that decide which of them count:
 * the relevance match against the campaign being planned, and the names of products
 * the owner linked other campaigns to (so a set-aside can say which product).
 */
import { buildDiagnosisIntent } from "@/lib/ads/business/pastEvidence";

export async function readPastCampaigns({
  readers, supabase, userId, integration, cache, cacheUpdates, product, productId, objective, industry,
}) {
  const pastAdSets = await readers.loadPastAdSets({ supabase, userId, integration, cache, cacheUpdates });
  if (!Array.isArray(pastAdSets) || !pastAdSets.length) return { pastAdSets: pastAdSets || [] };

  const intent = buildDiagnosisIntent({ product, objective, industry, nowIso: new Date().toISOString() });
  const tagged = [...new Set(pastAdSets.map((r) => r?.tagged_product_id).filter((id) => id && id !== productId))];
  const [relevance, names] = await Promise.all([
    readers.matchRelevance({ pastAdSets, intent, cache, cacheUpdates }).catch(() => null),
    readers.loadProductNames({ supabase, userId, ids: tagged }).catch(() => null),
  ]);
  return { pastAdSets, relevance, names };
}
