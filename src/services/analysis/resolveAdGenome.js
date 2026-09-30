/**
 * Resolve the creative GENOME for a set of live Meta ads — the angle × hook ×
 * copy × format behind each ad — by joining on the key stamped at push time.
 *
 * The join that actually works: generated_ads.meta_ad_id → the live ad's id
 * (adSummaries.id), then generated_ads.experiment_id → creative_experiments for
 * the angle. (The prior code joined generated_ads.id to the meta id and read a
 * non-existent `angle` column, so it never matched — this is the corrected path.)
 *
 * Genome only exists for Blot-CREATED ads. Imported campaigns have no
 * generated_ads rows, so this returns an empty map for them — the observation is
 * still recorded with its outcome + confounds, just without a genome.
 */

/**
 * @param {object} adminClient
 * @param {string} userId
 * @param {string[]} metaAdIds - live Meta ad ids (adSummaries.id)
 * @returns {Promise<Map<string, object>>} meta_ad_id → { angle, persona, hook, headline, cta, format, tags }
 */
export async function resolveAdGenome(adminClient, userId, metaAdIds) {
  const ids = [...new Set((metaAdIds || []).filter(Boolean))];
  if (!adminClient || !userId || !ids.length) return new Map();

  const { data: ads } = await adminClient
    .from("generated_ads")
    .select("meta_ad_id, experiment_id, copy_data, format, metadata")
    .eq("user_id", userId)
    .in("meta_ad_id", ids);
  if (!ads?.length) return new Map();

  const expIds = [...new Set(ads.map((a) => a.experiment_id).filter(Boolean))];
  const expMap = new Map();
  if (expIds.length) {
    const { data: exps } = await adminClient
      .from("creative_experiments")
      .select("id, angle_id, persona_inferred")
      .in("id", expIds);
    for (const e of exps || []) expMap.set(e.id, e);
  }

  const out = new Map();
  for (const a of ads) {
    const exp = a.experiment_id ? expMap.get(a.experiment_id) : null;
    const cd = a.copy_data || {};
    out.set(a.meta_ad_id, {
      angle: exp?.angle_id || null,
      persona: exp?.persona_inferred || null,
      hook: cd.hookText || null,
      headline: cd.headline || null,
      cta: cd.ctaText || null,
      format: a.format || null,
      // Stamped at push (buildAdStrategyStamp). Null on ads built before tags existed.
      tags: a.metadata?.creative_tags || null,
    });
  }
  return out;
}
