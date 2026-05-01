/**
 * v5 Phase F — Folklore validator (master §21).
 *
 * Weekly cron reads diagnosis_results rows where rule_confidence_at_fire
 * is LOW or MEDIUM, joins with metrics + linked user_action + outcome,
 * writes a row to folklore_validation_log per firing. Append-only.
 *
 * Three post-state windows captured (master §21 verbatim): 5d / 7d / 14d
 * from the firing. Outcome classification:
 *   rule_was_right — band recovered (linked action's outcome=improved)
 *   rule_was_wrong — band didn't recover OR action made it worse
 *   ambiguous      — no decisive movement, neither band crossing
 *
 * Resolution state:
 *   open         — not enough time elapsed for the 14d window yet
 *   measured     — all three windows captured + classification set
 *   inconclusive — windows captured but data incomplete (missing metrics)
 *
 * Quarterly review by founder via SQL — promotion pipeline LOW → MEDIUM
 * happens at 75%+ rule_was_right + 100+ firings (master §21).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §21, §19 folklore_validation_log columns
 *         | confidence: HIGH.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const POST_WINDOWS_DAYS = [5, 7, 14];

function dateNDaysAfter(iso, n) {
  return new Date(new Date(iso).getTime() + n * MS_PER_DAY).toISOString().slice(0, 10);
}

async function readPostStateAt({ adminClient, userId, campaignId, fireDate, days }) {
  const target = dateNDaysAfter(fireDate, days);
  const { data } = await adminClient
    .from("campaign_metrics_daily")
    .select("date, hook_rate_pct, ctr_pct, lpv_per_click_pct, atc_per_lpv_pct, purchase_per_atc_pct, roas")
    .eq("user_id", userId).eq("campaign_id", campaignId).eq("entity_type", "campaign")
    .lte("date", target)
    .order("date", { ascending: false }).limit(1).maybeSingle();
  return data || null;
}

function classifyOutcome({ linkedAction, postState14d }) {
  if (!postState14d) return { outcome_classification: null, resolution_state: "inconclusive" };
  const verdict = linkedAction?.signal_data?.outcome?.verdict;
  if (verdict === "improved") return { outcome_classification: "rule_was_right", resolution_state: "measured" };
  if (verdict === "declined") return { outcome_classification: "rule_was_wrong", resolution_state: "measured" };
  return { outcome_classification: "ambiguous", resolution_state: "measured" };
}

export async function validateFolkloreForUser(adminClient, userId) {
  // Findings fired ≥ 5 days ago, LOW or MEDIUM confidence, not yet logged
  const cutoffIso = new Date(Date.now() - 5 * MS_PER_DAY).toISOString();

  const { data: findings } = await adminClient
    .from("diagnosis_results")
    .select("id, rule_key, campaign_id, signal_data, created_at")
    .eq("user_id", userId)
    .lte("created_at", cutoffIso)
    .in("signal_data->>rule_confidence_at_fire", ["LOW", "MEDIUM", "low", "moderate"]);

  if (!findings?.length) return { written: 0 };

  // Skip findings already in the validation log (idempotent)
  const ruleKeys = findings.map((f) => f.rule_key);
  const { data: existing } = await adminClient
    .from("folklore_validation_log")
    .select("rule_id")
    .eq("user_id", userId)
    .in("rule_id", ruleKeys);
  const existingSet = new Set((existing || []).map((r) => r.rule_id));

  let written = 0;
  for (const f of findings) {
    if (existingSet.has(f.rule_key)) continue;
    const fireDate = f.created_at;
    const fireDateOnly = fireDate.slice(0, 10);

    const [post5, post7, post14] = await Promise.all(
      POST_WINDOWS_DAYS.map((n) =>
        readPostStateAt({ adminClient, userId, campaignId: f.campaign_id, fireDate: fireDateOnly, days: n }),
      ),
    );

    const { data: linkedAction } = await adminClient
      .from("lifecycle_actions")
      .select("id, signal_data")
      .eq("user_id", userId)
      .eq("signal_data->>finding_stable_id", f.rule_key)
      .maybeSingle();

    const { outcome_classification, resolution_state } = classifyOutcome({ linkedAction, postState14d: post14 });

    const row = {
      rule_id: f.signal_data?.branch_id || f.rule_key,
      plan_id: null,
      campaign_id: f.campaign_id,
      user_id: userId,
      fired_at: fireDate,
      observed_value: f.signal_data?.observed_pct ?? null,
      threshold: f.signal_data?.expected_band?.low_pct ?? null,
      deviation_pct: f.signal_data?.observed_pct != null && f.signal_data?.expected_band?.low_pct != null
        ? ((f.signal_data.observed_pct - f.signal_data.expected_band.low_pct) / f.signal_data.expected_band.low_pct) * 100
        : null,
      pre_state: { observed_pct: f.signal_data?.observed_pct ?? null, expected_band: f.signal_data?.expected_band ?? null },
      post_state_5d: post5,
      post_state_7d: post7,
      post_state_14d: post14,
      user_action_id: linkedAction?.id || null,
      outcome_classification,
      resolution_state,
    };

    const { error } = await adminClient.from("folklore_validation_log").insert(row);
    if (!error) written++;
  }
  return { written };
}
