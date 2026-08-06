/**
 * Decides whether to show a user the in-app testimonial prompt, and which
 * moment fired it. Server-side and deterministic — the client never decides
 * eligibility, so the chat card and the campaign-page card can never disagree.
 *
 * Two trigger moments, both recorded on testimonials.trigger_reason:
 *
 *   beat_break_even  first campaign whose real CPA came in under the plan's
 *                    break-even. The best quote you can get ("cut our CPA
 *                    from $80 to $31") because they have just watched Blot
 *                    make them money.
 *   engaged          14 days live and analyzed, outcome ignored. Volume, so
 *                    the pipeline isn't starved while waiting for wins.
 *
 * The split matters later: Track B (the G2 prompt) may only ever fire on
 * `engaged`. G2's guidelines forbid collecting by a method that segments out
 * potentially negative reviews, and gating the ask on a good outcome does
 * exactly that. Track A is our own marketing surface and has no such limit.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const MIN_DAYS_FOR_OUTCOME = 7; // enough data for a CPA to mean anything
const MIN_DAYS_FOR_ENGAGED = 14;
const MIN_CONVERSIONS = 3; // below this a CPA is noise, not a result
const DISMISS_COOLDOWN_DAYS = 60;
const MAX_DISMISSALS = 2; // two asks is persistence, three is nagging

const no = (reason) => ({ eligible: false, reason, triggerReason: null });

/**
 * @returns {{ eligible: boolean, reason: string, triggerReason: string|null }}
 */
export async function evaluateReviewPrompt({ userId, supabase }) {
  const now = Date.now();

  // ── Terminal + cooldown states, cheapest check first ──────────────
  //
  // FAIL CLOSED. This row is the only record that the user already answered
  // or waved the card away, so if we can't read it we can't know, and the
  // failure mode of guessing wrong is nagging someone who already said no.
  // A missing table (migration not run) lands here too.
  const { data: existing, error: lookupError } = await supabase
    .from("testimonials")
    .select("submitted_at, dismiss_count, last_dismissed_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (lookupError) {
    console.error("[review-prompt] testimonials lookup failed:", lookupError.message);
    return no("lookup_failed");
  }
  if (existing?.submitted_at) return no("already_submitted");
  if ((existing?.dismiss_count || 0) >= MAX_DISMISSALS) return no("dismissed_enough");
  if (existing?.last_dismissed_at) {
    const since = now - new Date(existing.last_dismissed_at).getTime();
    if (since < DISMISS_COOLDOWN_DAYS * DAY_MS) return no("cooling_down");
  }

  // ── They have to have seen an analysis. That's the whole premise ──
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", userId)
    .maybeSingle();
  if (!profile?.getting_started?.campaign_analyzed) return no("never_analyzed");

  // ── Oldest campaign that actually went live. went_live_at rather than
  // status, so a campaign they later paused still counts as experience. ──
  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("id, meta_campaign_id, went_live_at")
    .eq("user_id", userId)
    .not("went_live_at", "is", null)
    .order("went_live_at", { ascending: true })
    .limit(1);

  const campaign = campaigns?.[0];
  if (!campaign) return no("never_live");

  const daysLive = (now - new Date(campaign.went_live_at).getTime()) / DAY_MS;
  if (daysLive < MIN_DAYS_FOR_OUTCOME) return no("too_early");

  // ── Best moment: real CPA beat the plan's break-even ──────────────
  if (await beatBreakEven({ userId, campaign, supabase })) {
    return { eligible: true, reason: "ok", triggerReason: "beat_break_even" };
  }

  // ── Fallback: they've simply been at it long enough ───────────────
  if (daysLive >= MIN_DAYS_FOR_ENGAGED) {
    return { eligible: true, reason: "ok", triggerReason: "engaged" };
  }

  return no("awaiting_result");
}

/**
 * Real CPA over the last 7 days against the plan's break-even ceiling. Both
 * halves can be missing (no Meta sync yet, upper-funnel plan with no
 * break-even) — any missing piece means "can't say", which reads as false so
 * the caller falls through to the `engaged` moment.
 */
async function beatBreakEven({ userId, campaign, supabase }) {
  if (!campaign.meta_campaign_id) return false;

  const since = new Date(Date.now() - MIN_DAYS_FOR_OUTCOME * DAY_MS)
    .toISOString()
    .slice(0, 10);

  const { data: rows } = await supabase
    .from("campaign_metrics_daily")
    .select("spend_cents, conversions")
    .eq("user_id", userId)
    .eq("entity_type", "campaign")
    .eq("entity_id", campaign.meta_campaign_id)
    .gte("date", since);

  const spend = (rows || []).reduce((sum, r) => sum + (r.spend_cents || 0), 0);
  const conversions = (rows || []).reduce((sum, r) => sum + (r.conversions || 0), 0);
  if (conversions < MIN_CONVERSIONS || spend <= 0) return false;

  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("user_id", userId)
    .eq("campaign_entity_id", campaign.id)
    .maybeSingle();

  // Written to either spot depending on which builder produced the plan.
  const pd = plan?.plan_data || {};
  const breakEven = pd.break_even_cpa_cents ?? pd.success_metrics?.break_even_cpa_cents;
  if (!breakEven) return false;

  return spend / conversions < breakEven;
}
