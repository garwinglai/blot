/**
 * Archetype library — barrel exports.
 *
 * v0 archetypes: BROAD_ACQUISITION, BROAD_PLUS_RETENTION, COLD_LAUNCH.
 *
 * Deferred to v1: RETARGETING_DPA (requires catalog infra), SCALE_WINNER
 * (requires populated campaign history with calibrated_metrics confidence
 * "high"). Add new archetype = (1) write a playbook file, (2) add to
 * selector's ARCHETYPES list, (3) add the name to schema.js ArchetypeName
 * union typedef.
 *
 * Quarterly Meta refresh: review each archetype's last_meta_review stamp.
 * If > 90 days old, validate its spec against current Meta business help
 * docs + metaUpdatesPlaybook feed; bump the stamp; edit spec if practice
 * has shifted.
 */

import broadAcquisition from "./broadAcquisition";
import broadPlusRetention from "./broadPlusRetention";
import coldLaunch from "./coldLaunch";

export { broadAcquisition, broadPlusRetention, coldLaunch };
export {
  ARCHETYPES,
  getArchetypeByName,
  selectArchetype,
} from "./selector";

/**
 * Quarterly review helper — returns archetypes whose `last_meta_review`
 * stamp is older than `staleDays`. Use in a periodic task to surface
 * playbooks needing validation against current Meta guidance.
 *
 * @param {number} [staleDays=90]
 * @returns {Array<{ name: string, last_meta_review: string, age_days: number }>}
 */
export function findStaleArchetypes(staleDays = 90) {
  const now = Date.now();
  const all = [broadAcquisition, broadPlusRetention, coldLaunch];
  return all
    .map((a) => {
      const reviewedAt = a.last_meta_review ? new Date(a.last_meta_review).getTime() : null;
      if (!reviewedAt) return { name: a.name, last_meta_review: null, age_days: Infinity };
      return {
        name: a.name,
        last_meta_review: a.last_meta_review,
        age_days: Math.floor((now - reviewedAt) / (1000 * 60 * 60 * 24)),
      };
    })
    .filter((entry) => entry.age_days > staleDays);
}
