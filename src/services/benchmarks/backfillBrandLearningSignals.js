/**
 * backfillBrandLearningSignals — one-shot helper. Computes the L2-shape
 * rollup from product_learnings for each brand and writes it into
 * branding.learning_signals so v4 read sites continue to work during
 * the v4→v5 transition.
 *
 * NOT a cron. NOT called from any runtime path. Founder invokes manually
 * during v5.x as needed; column itself is slated for removal in v5.1
 * per master §19.
 *
 * Idempotent: re-running overwrites the row in place.
 *
 * Aggregation shape (matches existing learning_signals JSONB):
 *   {
 *     winning_angles: [],
 *     losing_angles: [],
 *     winning_audiences: [],
 *     notes: ["Backfilled from product_learnings on YYYY-MM-DD"]
 *   }
 */

const DECISIVE_LOSER_CPA_VARIANCE_PCT = 50;

export async function backfillBrandLearningSignals({ supabase, userId } = {}) {
  if (!supabase || !userId) return { updated: 0, reason: "missing_args" };

  const { data: brandings } = await supabase
    .from("branding")
    .select("id, business_id")
    .eq("business_id", userId);

  if (!brandings?.length) return { updated: 0, reason: "no_branding_row" };

  const { data: learnings } = await supabase
    .from("product_learnings")
    .select("winning_angles, losing_angles, audience_insights, variance, actual_metrics, blot_assessment")
    .eq("user_id", userId);

  const signals = aggregateSignals(learnings || []);
  signals.notes = [...(signals.notes || []), `Backfilled from product_learnings on ${new Date().toISOString().slice(0, 10)}`];

  let updated = 0;
  for (const row of brandings) {
    const { error } = await supabase
      .from("branding")
      .update({ learning_signals: signals })
      .eq("id", row.id);
    if (!error) updated += 1;
  }

  return { updated, signals };
}

function aggregateSignals(rows) {
  const winningAngles = new Set();
  const losingAngles = new Set();
  const winningAudiences = new Map();

  for (const r of rows) {
    const isLoser = (r.variance?.cpa_pct || 0) > DECISIVE_LOSER_CPA_VARIANCE_PCT;

    for (const a of r.winning_angles || []) {
      if (!isLoser) winningAngles.add(a);
    }
    for (const a of r.losing_angles || []) losingAngles.add(a);

    const aud = r.audience_insights?.audience_type;
    const cpa = r.actual_metrics?.cpa_cents;
    if (aud && cpa && !isLoser) {
      const cur = winningAudiences.get(aud) || { audience_type: aud, total_cpa: 0, n: 0 };
      cur.total_cpa += cpa;
      cur.n += 1;
      winningAudiences.set(aud, cur);
    }
  }

  return {
    winning_angles: [...winningAngles],
    losing_angles: [...losingAngles],
    winning_audiences: [...winningAudiences.values()].map((a) => ({
      audience_type: a.audience_type,
      avg_cpa_cents: Math.round(a.total_cpa / a.n),
      campaigns: a.n,
    })),
  };
}
