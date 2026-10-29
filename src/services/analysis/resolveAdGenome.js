/**
 * Resolve the creative GENOME for a set of live Meta ads — the angle × hook ×
 * copy × format behind each ad.
 *
 * Read through loadLaunchedAds: meta_ads names the draft creative each Meta ad came
 * from, the creative holds the words and the angle, and the strategy stamp recorded at
 * launch holds the tags.
 *
 * ⚠️ The old join read hook, headline and button off generated_ads.copy_data, which the
 * launch never filled, so every genome came back with the angle and nothing else.
 *
 * Genome only exists for Blot-CREATED ads. Imported campaigns have no meta_ads rows, so
 * this returns an empty map for them — the observation is still recorded with its
 * outcome + confounds, just without a genome.
 */

import { loadLaunchedAds } from "@/services/metaAds/loadLaunchedAds";

/**
 * @param {object} adminClient
 * @param {string} userId
 * @param {string[]} metaAdIds - live Meta ad ids (adSummaries.id)
 * @returns {Promise<Map<string, object>>} meta_ad_id → { angle, persona, hook, headline, cta, format, tags }
 */
export async function resolveAdGenome(adminClient, userId, metaAdIds) {
  const ids = [...new Set((metaAdIds || []).filter(Boolean))];
  if (!adminClient || !userId || !ids.length) return new Map();

  const launched = await loadLaunchedAds(adminClient, userId, { metaAdIds: ids });
  const out = new Map();
  for (const row of launched) {
    const c = row.creative || {};
    out.set(row.meta_ad_id, {
      // The launch slug, same key the genome has always grouped on.
      angle: c.angle_id || null,
      persona: null,
      hook: c.hook || null,
      headline: c.headline || null,
      cta: c.cta || null,
      format: c.media_type || null,
      // Stamped at launch (buildAdStrategyStamp). Null on ads built before tags existed.
      tags: row.strategy?.creative_tags || null,
    });
  }
  return out;
}
