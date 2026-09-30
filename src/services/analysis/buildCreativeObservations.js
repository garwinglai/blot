/**
 * Turn a confound-aware cohort read (evaluateAdCohort) + a genome map
 * (resolveAdGenome) into what product_learnings stores about creative.
 *
 * Design stance (see evaluateAdWinners): capture faithful, graded OBSERVATIONS,
 * not a bare verdict. The rich store is `creative_insights` — every ad-set test,
 * its winner + losers with their genomes, the grade, and the confounds that say
 * how much to trust it. That's what read-time interpretation (the planner) reads.
 *
 * Every observation carries BOTH reads: which ad won, and which ANGLE won once that
 * angle's ads are pooled. They are different questions as soon as an angle carries more
 * than one execution, and the owner is owed both — the ad read says what to run again,
 * the angle read says what to argue again.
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

/**
 * The pooled ANGLE read, as the observation carries it: which argument won across every
 * way it was said, with the same grade and confounds the ad read gets. A pooled row's id
 * IS its angle, so there is no genome lookup here — the grouping was the pooling.
 */
function shapeAngleRead(read, key = "angle") {
  if (!read) return null;
  const row = (a) => (a ? { [key]: a.id, ad_ids: a.ad_ids || [], cpa_cents: a.cpa_cents || null, conversions: a.conversions || 0, impressions: a.impressions || 0, ctr: a.ctr || null, spend_cents: a.spend_cents || null, impression_share: a.impression_share ?? null } : null);
  return {
    metric: read.metric,
    confidence: read.confidence,
    confidence_reasons: read.confidence_reasons,
    meta_allocated: read.meta_allocated,
    angle_count: read.variantCount,
    winner: row(read.winners?.[0]),
    losers: (read.losers || []).map(row),
  };
}

/**
 * Below this share of its set's impressions an ad was not tested, it was passed over.
 *
 * ⚠️ FOUR OUTCOMES, NOT TWO. Owner call 2026-09-29: an ad Meta starved is not a loser, and
 * filing it as one teaches the next campaign to avoid something nobody saw. So every ad in a
 * read says which it was: won, lost a fair share of delivery, starved of it, or too early to
 * say because nothing has converted.
 */
const STARVED_SHARE = 0.2;

function outcomeOf(ad, role, read) {
  if (role === "winner") return "won";
  const starved = (ad?.impression_share ?? 1) < STARVED_SHARE;
  if (role === "loser") return read?.meta_allocated && starved ? "starved" : "lost";
  return starved ? "starved" : "too_early";
}

/** Each pooled tag read, keyed by its dimension. Null when no dimension read. */
function shapeTagReads(tags) {
  if (!tags) return null;
  const out = Object.fromEntries(Object.entries(tags).map(([dim, read]) => [dim, shapeAngleRead(read, "value")]));
  return Object.keys(out).length ? out : null;
}

function shapeAd(ad, genome, role = null, read = null) {
  if (!ad) return null;
  return {
    ad_id: ad.id,
    outcome: role ? outcomeOf(ad, role, read) : null,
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
      winner: shapeAd(winner, genome, "winner", read),
      losers: (read.losers || []).map((l) => shapeAd(l, genome, "loser", read)),
      // The ads the read could not rank: starved of delivery, or nothing converted yet.
      unread: (read.inconclusive || []).map((a) => shapeAd(a, genome, "unread", read)),
      angles: shapeAngleRead(read.angles),
      // The same set pooled by picture, hook type and offer (evaluateTags).
      tags: shapeTagReads(read.tags),
    };
  });

  // Conservative flat lists. Winners: any trusted read (incl. Meta's picks).
  // Losers: only from a FAIR head-to-head — a Meta-starved ad wasn't tested, so
  // we never condemn its angle.
  //
  // ⚠️ THE ANGLE READ ANSWERS THIS, AND THE AD READ ONLY STANDS IN FOR IT. Asked which
  // ANGLE won, the pooled read is the direct answer; the per-ad read answers "whose ad
  // won", which is the same thing only while an angle has one ad. Where an angle carries
  // two, crediting the winning ad's angle hands the prize to the best single execution
  // and puts that same angle in the losing list for its weaker one. Each set uses its
  // angle read when it has one and falls back to the ads when it does not — an imported
  // campaign, or a set whose ads carry no genome.
  const winnerAngles = new Set();
  const loserAngles = new Set();
  for (const set of adSets) {
    const read = set.angles || set;
    if (!TRUSTED.has(read.confidence)) continue;
    const angleOf = set.angles ? (row) => row.id : (row) => genome.get(row.id)?.angle;
    const wAngle = read.winners?.[0] && angleOf(read.winners[0]);
    if (wAngle) winnerAngles.add(wAngle);
    if (read.meta_allocated) continue; // starved losers give no fair signal
    for (const l of read.losers || []) {
      const lAngle = angleOf(l);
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
