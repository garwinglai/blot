/**
 * Turn a confound-aware cohort read (evaluateAdCohort) + a genome map
 * (resolveAdGenome) into what product_learnings stores about creative.
 *
 * Design stance (see evaluateAdWinners): capture faithful, graded OBSERVATIONS,
 * not a bare verdict. The rich store is `creative_insights` — every ad-set test,
 * its winner + losers with their genomes, the grade, and the confounds that say
 * how much to trust it. That's what read-time interpretation (the planner) reads.
 *
 * `winning_angles` / `losing_angles` are a CONSERVATIVE projection on top:
 *   - A winner's angle makes `winning_angles` when the read is graded moderate+.
 *     This INCLUDES Meta-allocated picks — in a CBO-heavy world Meta concentrates
 *     delivery, so excluding them would leave the list perpetually empty; Meta's
 *     pick is a real signal worth leading with. The nuance (was it a fair test or
 *     Meta's pick) rides on each observation for read-time to weigh.
 *   - A loser's angle makes `losing_angles` ONLY from a fair head-to-head read
 *     (NOT meta_allocated). When Meta starved an ad, we have no fair data on it —
 *     condemning that angle would wrongly narrow the creative over time.
 * Directional / thin leads are never dropped; they live in creative_insights with
 * their grade attached, for the LLM to weigh. Pure — no I/O, fully testable.
 */

const TRUSTED = new Set(["moderate", "high"]);

function shapeAd(ad, genome) {
  if (!ad) return null;
  return {
    ad_id: ad.id,
    genome: genome.get(ad.id) || null,
    cpa_cents: ad.cpa_cents || null,
    conversions: ad.conversions || 0,
    impressions: ad.impressions || 0,
    ctr: ad.ctr || null,
    spend_cents: ad.spend_cents || null,
    impression_share: ad.impression_share ?? null,
  };
}

/**
 * @param {{ adSets: object[] }} cohort - evaluateAdCohort output
 * @param {Map<string, object>} genome - resolveAdGenome output (may be empty)
 * @returns {{ observations, winning_angles, losing_angles, creative_insights }}
 */
export function buildCreativeObservations(cohort, genome = new Map()) {
  const adSets = cohort?.adSets || [];
  const observations = adSets.map((read) => {
    const winner = read.winners?.[0] || null;
    return {
      adset_id: read.adsetId,
      metric: read.metric,
      confidence: read.confidence,
      confidence_reasons: read.confidence_reasons,
      meta_allocated: read.meta_allocated,
      winner_impression_share: read.winner_impression_share ?? null,
      significance: {
        method: read.significance?.method || null,
        passed: !!read.significance?.passed,
        statistic: read.significance?.statistic ?? null,
      },
      winner: shapeAd(winner, genome),
      losers: (read.losers || []).map((l) => shapeAd(l, genome)),
    };
  });

  // Conservative flat lists. Winners: any trusted read (incl. Meta's picks).
  // Losers: only from a FAIR head-to-head — a Meta-starved ad wasn't tested, so
  // we never condemn its angle.
  const winnerAngles = new Set();
  const loserAngles = new Set();
  for (const read of adSets) {
    if (!TRUSTED.has(read.confidence)) continue;
    const wAngle = read.winners?.[0] && genome.get(read.winners[0].id)?.angle;
    if (wAngle) winnerAngles.add(wAngle);
    if (read.meta_allocated) continue; // starved losers give no fair signal
    for (const l of read.losers || []) {
      const lAngle = genome.get(l.id)?.angle;
      if (lAngle) loserAngles.add(lAngle);
    }
  }
  const winning_angles = [...winnerAngles];
  const losing_angles = [...loserAngles].filter((a) => !winnerAngles.has(a));

  const creative_insights = observations.length
    ? {
        method: "per_ad_set_winner_v2",
        ad_set_reads: observations.length,
        // Split so a reader can tell a fair head-to-head from Meta's pick at a
        // glance: head_to_head reads are the clean creative tests; meta_allocated
        // reads are trustworthy-but-softer (strongest when they repeat).
        head_to_head_reads: adSets.filter((r) => TRUSTED.has(r.confidence) && !r.meta_allocated).length,
        meta_allocated_reads: adSets.filter((r) => TRUSTED.has(r.confidence) && r.meta_allocated).length,
        observations,
      }
    : null;

  return { observations, winning_angles, losing_angles, creative_insights };
}
