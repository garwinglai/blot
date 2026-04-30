/**
 * Wins detector — surfaces what's outperforming.
 *
 * Pulls four sources of "outperformer" signal that already exist in our
 * pipeline but are never surfaced to the user:
 *   1. campaign_health_scores.segment_signal.highPerforming
 *      (audiences/placements/devices beating the campaign CPA)
 *   2. campaign_health_scores.creative_signal.winners
 *      (ads beating the campaign average conversion rate)
 *   3. plan_checkpoints with assessment='outperforming'
 *      (Blot's variance pipeline already verified this)
 *   4. campaign-level CTR/ROAS beating the resolved benchmark p75
 *      (the benchmark cascade in resolveBenchmarks gives us this)
 *
 * Output is ranked top 3 by magnitude. Magnitude is the % gap between
 * value and comparator — bigger gap = more impressive win.
 */

const TOP_WINS = 3;

export async function detectWins({ supabase, userId, campaignId, planData }) {
  const wins = [];

  // 1 + 2: read latest campaign_health_scores row
  const { data: health } = await supabase
    .from("campaign_health_scores")
    .select("segment_signal, creative_signal")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .order("computed_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (health?.segment_signal?.highPerforming?.length) {
    for (const seg of health.segment_signal.highPerforming) {
      // ratio < 1 = better than reference (lower CPA). Magnitude = how much better.
      if (seg.ratio < 1) {
        wins.push({
          scope: "segment",
          label: `${formatBreakdown(seg.breakdownType)} ${seg.breakdownValue}`,
          evidence: {
            metric: "CPA",
            value: seg.cpaCents,
            comparator: "campaign avg",
            comparator_value: Math.round(seg.cpaCents / seg.ratio),
          },
          magnitude: Math.round((1 - seg.ratio) * 100),
        });
      }
    }
  }

  if (health?.creative_signal?.winners?.length) {
    for (const ad of health.creative_signal.winners.slice(0, 2)) {
      wins.push({
        scope: "ad",
        label: `Ad ${shortId(ad.adId)}`,
        evidence: {
          metric: "conversion rate",
          value: ad.kpi,
          comparator: "campaign avg",
          comparator_value: null,
        },
        // KPI is conversions/impressions — multiply by 10000 for a comparable %
        magnitude: Math.round((ad.kpi || 0) * 10000),
      });
    }
  }

  // 3: outperforming checkpoints (most recent first)
  const { data: checkpoints } = await supabase
    .from("plan_checkpoints")
    .select("checkpoint_day, checkpoint_type, recommendation, variance, checkpoint_date")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("assessment", "outperforming")
    .order("checkpoint_date", { ascending: false })
    .limit(2);

  for (const cp of checkpoints || []) {
    const cpaPct = cp.variance?.cpa_pct;
    wins.push({
      scope: "checkpoint",
      label: `Day ${cp.checkpoint_day} ${labelForCheckpoint(cp.checkpoint_type)}`,
      evidence: {
        metric: cpaPct != null ? "CPA vs target" : "checkpoint verdict",
        value: cpaPct != null ? cpaPct : "outperforming",
        comparator: "plan target",
        comparator_value: null,
      },
      magnitude: cpaPct != null ? Math.abs(cpaPct) : 25,
    });
  }

  // 4: campaign-level beats vs resolved benchmark p75
  const benchmarks = planData?.resolved_benchmarks;
  if (benchmarks) {
    const last7 = await fetchLast7DayAggregates(supabase, userId, campaignId);
    if (last7) {
      // CTR beating p75
      if (benchmarks.p75_ctr_pct && last7.ctr_pct > benchmarks.p75_ctr_pct) {
        wins.push({
          scope: "campaign",
          label: "CTR beating industry p75",
          evidence: {
            metric: "CTR",
            value: last7.ctr_pct,
            comparator: "industry p75",
            comparator_value: benchmarks.p75_ctr_pct,
          },
          magnitude: Math.round(((last7.ctr_pct - benchmarks.p75_ctr_pct) / benchmarks.p75_ctr_pct) * 100),
        });
      }
      // ROAS beating p75
      if (benchmarks.p75_roas && last7.roas > benchmarks.p75_roas) {
        wins.push({
          scope: "campaign",
          label: "ROAS beating industry p75",
          evidence: {
            metric: "ROAS",
            value: last7.roas,
            comparator: "industry p75",
            comparator_value: benchmarks.p75_roas,
          },
          magnitude: Math.round(((last7.roas - benchmarks.p75_roas) / benchmarks.p75_roas) * 100),
        });
      }
    }
  }

  return wins.sort((a, b) => b.magnitude - a.magnitude).slice(0, TOP_WINS);
}

async function fetchLast7DayAggregates(supabase, userId, campaignId) {
  const since = new Date(Date.now() - 7 * 86400 * 1000).toISOString().split("T")[0];
  const { data: rows } = await supabase
    .from("campaign_metrics_daily")
    .select("spend_cents, impressions, clicks, conversion_value_cents")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .gte("date", since);

  if (!rows || rows.length === 0) return null;

  const t = rows.reduce((a, r) => ({
    spend_cents: a.spend_cents + (r.spend_cents || 0),
    impressions: a.impressions + (r.impressions || 0),
    clicks: a.clicks + (r.clicks || 0),
    conversion_value_cents: a.conversion_value_cents + (r.conversion_value_cents || 0),
  }), { spend_cents: 0, impressions: 0, clicks: 0, conversion_value_cents: 0 });

  return {
    ctr_pct: t.impressions > 0 ? Math.round((t.clicks / t.impressions) * 10000) / 100 : 0,
    roas: t.spend_cents > 0 ? Math.round((t.conversion_value_cents / t.spend_cents) * 100) / 100 : 0,
  };
}

function formatBreakdown(type) {
  const labels = { age: "Age", gender: "Gender", placement: "Placement", device: "Device", country: "Country", region: "Region" };
  return labels[type] || type;
}

function shortId(id) {
  if (!id) return "—";
  return `…${String(id).slice(-4)}`;
}

function labelForCheckpoint(type) {
  const labels = {
    launch_health: "launch health",
    early_signal: "early signal",
    learning_review: "week 1",
    audience_comparison: "audience review",
    strategy_decision: "strategy review",
    mid_flight_review: "mid-flight",
    wrap_up: "wrap-up",
  };
  return labels[type] || type;
}
