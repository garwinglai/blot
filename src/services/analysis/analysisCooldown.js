/**
 * Reanalyze cooldown — stop the same campaign being re-read minutes apart.
 *
 * Every analysis is a live Meta fetch plus the highest-cost LLM call in the app, and it
 * appends a full row (the written read + the whole fact sheet) to campaign_health_scores.
 * Nothing stopped a second click, so one dogfood campaign accumulated 28 analyses in a
 * single day. The cost is the least of it:
 *
 *   - Meta reports on a delay (delivery settles same-day, conversions back-fill for days),
 *     so a read five minutes later is the SAME data. There is no new information to find.
 *   - The analyzer feeds itself `prior_reads` — its own last written reads, framed as
 *     "what you concluded last time, reaffirm or revise it". Re-reading immediately hands
 *     the model its own five-minute-old opinion as prior thinking, which it then agrees
 *     with. That is an echo, not continuity.
 *
 * THE ESCAPE HATCH MATTERS AS MUCH AS THE GATE: when the owner has EXECUTED a move since
 * the last read (approved a scale, paused an ad), the campaign genuinely changed and a
 * fresh read is legitimate — so the cooldown lifts immediately. Waiting out a timer after
 * acting would be the exact moment Blot feels obstructive.
 */

// Minutes between reads of the same campaign. 15 is comfortably inside Meta's own
// reporting lag, so nothing new can have landed. Set 0 to disable (tests / debugging).
export const ANALYSIS_COOLDOWN_MINUTES = Number(process.env.ANALYSIS_COOLDOWN_MINUTES ?? 15);

const MS_MINUTE = 60000;

/**
 * Pure verdict — no I/O, so the rules are directly testable.
 *
 * @param {object} args
 * @param {string|null} args.lastAnalyzedAt - ISO timestamp of the newest health row, or null
 * @param {string|null} [args.lastActionAt]  - ISO timestamp of the newest EXECUTED move, or null
 * @param {number} [args.now]                - epoch ms
 * @param {number} [args.minutes]            - cooldown length
 * @returns {{ blocked: boolean, secondsLeft: number, lastAnalyzedAt: string|null, reason: string }}
 */
export function cooldownVerdict({ lastAnalyzedAt, lastActionAt = null, now = Date.now(), minutes = ANALYSIS_COOLDOWN_MINUTES }) {
  const allow = (reason) => ({ blocked: false, secondsLeft: 0, lastAnalyzedAt: lastAnalyzedAt || null, reason });

  if (!(minutes > 0)) return allow("disabled");
  if (!lastAnalyzedAt) return allow("no_prior_analysis"); // first read is always free

  const analyzedMs = Date.parse(lastAnalyzedAt);
  if (Number.isNaN(analyzedMs)) return allow("unreadable_timestamp"); // never block on bad data

  const elapsedMs = now - analyzedMs;
  // A clock skew that puts the last analysis in the future must not lock the owner out.
  if (elapsedMs < 0) return allow("clock_skew");
  if (elapsedMs >= minutes * MS_MINUTE) return allow("cooled_down");

  // The owner acted since the last read — the campaign is genuinely different now, so a
  // re-read is real work, not a repeat. This is the case where a timer would be hostile.
  const actionMs = lastActionAt ? Date.parse(lastActionAt) : NaN;
  if (!Number.isNaN(actionMs) && actionMs > analyzedMs) return allow("acted_since");

  return {
    blocked: true,
    secondsLeft: Math.max(1, Math.ceil((minutes * MS_MINUTE - elapsedMs) / 1000)),
    lastAnalyzedAt,
    reason: "cooling_down",
  };
}

/**
 * Read the two timestamps the verdict needs and apply it. Best-effort: any read failure
 * ALLOWS the analysis (a throttle must never be the reason a campaign can't be read).
 *
 * @param {object} args
 * @param {object} args.client          - Supabase client (user-scoped is fine, both tables are RLS'd)
 * @param {string} args.userId
 * @param {string} args.metaCampaignId
 * @returns {Promise<{ blocked, secondsLeft, lastAnalyzedAt, reason }>}
 */
export async function checkAnalysisCooldown({ client, userId, metaCampaignId, now = Date.now() }) {
  if (!client || !userId || !metaCampaignId || !(ANALYSIS_COOLDOWN_MINUTES > 0)) {
    return { blocked: false, secondsLeft: 0, lastAnalyzedAt: null, reason: "disabled" };
  }
  try {
    const [healthRes, actionRes] = await Promise.all([
      client
        .from("campaign_health_scores")
        .select("computed_at")
        .eq("user_id", userId)
        .eq("campaign_id", metaCampaignId)
        .order("computed_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("decision_log")
        .select("executed_at")
        .eq("user_id", userId)
        .eq("campaign_id", metaCampaignId)
        .not("executed_at", "is", null)
        .order("executed_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    return cooldownVerdict({
      lastAnalyzedAt: healthRes.data?.computed_at || null,
      lastActionAt: actionRes.data?.executed_at || null,
      now,
    });
  } catch {
    return { blocked: false, secondsLeft: 0, lastAnalyzedAt: null, reason: "check_failed" };
  }
}
