/**
 * Decides whether to show a user the in-app testimonial prompt, and which
 * moment fired it. Server-side and deterministic — the client never decides
 * eligibility, so the chat card and the campaign-page card can never disagree.
 *
 * A LADDER, not a gate. The first rung that goes true fires the prompt:
 *
 *   beat_break_even  real CPA came in under the plan's break-even. Best quote
 *                    available ("cut our CPA from $80 to $31"), so it sits on
 *                    top — but it can never block, because it depends on Meta
 *                    metrics having synced, which is not something the user
 *                    did and not something we control.
 *   shipped          Blot pushed a plan to Meta and 24h have passed. They
 *                    finished the core job. Deterministic and Blot-owned.
 *                    Excludes meta_inferred plans — the analyze route flips
 *                    those to status='pushed' too, so status alone would
 *                    count a mere analysis as a launch.
 *   analyzed         they analyzed TWO campaigns successfully. Not one: the
 *                    first analysis is an onboarding checklist item, so it
 *                    measures compliance rather than value. The second is
 *                    their own idea, and judgment is what Blot really sells.
 *   repeat_use       they built a second plan. Catches people who use Blot
 *                    for strategy but run the ads elsewhere, including
 *                    accounts whose live campaigns were imported from Meta
 *                    rather than pushed from here.
 *   tenure           90 days since signup with at least one plan. G2's own
 *                    recommended time-based trigger, and the floor that stops
 *                    this from silently reaching nobody.
 *
 * The v1 of this gated on campaigns.went_live_at AND getting_started
 * .campaign_analyzed. Against real data that was 1 campaign in 215 and 1 user
 * in 3 — it was measuring the two rarest events in the database. Neither is a
 * gate any more. went_live_at in particular is only stamped when Blot itself
 * pushes, so every imported Meta campaign scored zero on it.
 *
 * Track B (the G2 prompt) may fire on `shipped`, `repeat_use` or `tenure`, but
 * NEVER on `beat_break_even`. G2 forbids collecting by a method that segments
 * out potentially negative reviews, and an outcome-gated ask does exactly that.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const OUTCOME_WINDOW_DAYS = 7; // metrics window for the break-even read
const MIN_CONVERSIONS = 3; // below this a CPA is noise, not a result
const HOURS_AFTER_PUSH = 24; // let the dust settle before asking
const MIN_ANALYZED_FOR_RUNG = 2; // #1 is an onboarding checklist item, so it doesn't count
const MIN_PLANS_FOR_REPEAT = 2;
const TENURE_DAYS = 90; // G2's recommended time-based trigger
const DISMISS_COOLDOWN_DAYS = 90; // matches the common survey-fatigue guidance
const MAX_DISMISSALS = 2; // two asks is persistence, three is nagging

const no = (reason) => ({ eligible: false, reason, triggerReason: null });
const yes = (triggerReason) => ({ eligible: true, reason: "ok", triggerReason });

/**
 * @param {object} args
 * @param {string} args.userId
 * @param {string} [args.userCreatedAt] signup timestamp, for the tenure rung
 * @returns {{ eligible: boolean, reason: string, triggerReason: string|null }}
 */
export async function evaluateReviewPrompt({ userId, userCreatedAt, supabase }) {
  const now = Date.now();

  // ── Terminal + cooldown states, cheapest check first ──────────────
  //
  // FAIL CLOSED. This row is the only record that the user already answered
  // or waved the card away, so if we can't read it we can't know, and the
  // failure mode of guessing wrong is nagging someone who already said no.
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

  // ── Plans are the spine of every rung below. No plan, no opinion ──
  const { data: plans } = await supabase
    .from("campaign_plans")
    .select("id, status, source, campaign_entity_id, updated_at, last_analyzed_at, analysis_error")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (!plans?.length) return no("no_plans");

  // ── Rung 1: results beat break-even. Preferred, never required ────
  if (await beatBreakEven({ userId, plans, supabase })) return yes("beat_break_even");

  // ── Rung 2: they shipped one, and the dust has settled ────────────
  //
  // status='pushed' alone is NOT "they pushed to Meta". The analyze route
  // flips inferred plans to 'pushed' so cron keeps watching them, so a plan
  // that was only ever analyzed carries the same status as one Blot actually
  // launched. Excluding meta_inferred is what separates them: an inferred
  // plan is a retrofit of a campaign that already existed in Meta, so Blot
  // never pushed it.
  //
  // Without this filter, analyzing one imported campaign — which is the
  // onboarding checklist item — fires the prompt 24h later through this rung,
  // which is exactly the contamination the `analyzed` rung guards against.
  const pushed = plans.filter((p) => p.status === "pushed" && p.source !== "meta_inferred");
  const settled = pushed.some(
    (p) => p.updated_at && now - new Date(p.updated_at).getTime() >= HOURS_AFTER_PUSH * 60 * 60 * 1000
  );
  if (settled) return yes("shipped");

  // ── Rung 3: they analyzed TWO campaigns, not one ──────────────────
  //
  // Two, because the FIRST analysis is an onboarding step — the welcome
  // tutorial's third activation task hands the owner "Analyze my most recent
  // campaign for me" as a prefilled prompt (see lib/tutorial/tutorialScript).
  // Firing on it would measure onboarding compliance, not value, and Apple's
  // guidance is explicit that you never ask during onboarding. The second
  // analysis is always the user's own idea.
  //
  // ⚠️ THE SURFACE MOVED, THE REASONING DID NOT. This used to name the floating
  // Getting Started checklist, which the tutorial replaced; the prompt it hands
  // over is the same one.
  //
  // Counting PLANS rather than runs is deliberate. last_analyzed_at is
  // overwritten on re-analysis so it can't count, and analysis_ledger only
  // writes when a run surfaces an advisory, so it undercounts. Distinct
  // analyzed plans is the one signal that's always written and unambiguous.
  //
  // Plans carrying analysis_error don't count: the card renders where the
  // analysis output goes, and following a failure with "leave us a review" is
  // the worst timing available.
  const analyzed = plans.filter((p) => p.last_analyzed_at && !p.analysis_error);
  if (analyzed.length >= MIN_ANALYZED_FOR_RUNG) return yes("analyzed");

  // ── Rung 4: they came back and did it again ───────────────────────
  if (plans.length >= MIN_PLANS_FOR_REPEAT) return yes("repeat_use");

  // ── Rung 4: floor, so this can never reach nobody ─────────────────
  if (userCreatedAt) {
    const daysSinceSignup = (now - new Date(userCreatedAt).getTime()) / DAY_MS;
    if (daysSinceSignup >= TENURE_DAYS) return yes("tenure");
  }

  return no("too_early");
}

/**
 * Real CPA over the last 7 days against the plan's break-even ceiling, for the
 * user's most recently touched pushed campaign.
 *
 * Every input here can legitimately be missing — no Meta sync yet, an
 * upper-funnel plan with no break-even, a campaign that hasn't spent. Any gap
 * returns false, which drops through to the next rung rather than blocking.
 */
async function beatBreakEven({ userId, plans, supabase }) {
  const pushed = plans.find((p) => p.status === "pushed" && p.campaign_entity_id);
  if (!pushed) return false;

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("meta_campaign_id")
    .eq("id", pushed.campaign_entity_id)
    .maybeSingle();
  if (!campaign?.meta_campaign_id) return false;

  const since = new Date(Date.now() - OUTCOME_WINDOW_DAYS * DAY_MS).toISOString().slice(0, 10);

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

  const { data: planRow } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", pushed.id)
    .maybeSingle();

  // Break-even is the plan's side check (planGoal.js), present only when a margin or the owner's
  // close rate priced a result. Without one there is no profit to ask a review on.
  const pd = planRow?.plan_data || {};
  const breakEven = pd.commitment?.side_check?.break_even_per_result_cents ?? pd.commitment?.break_even_per_result_cents;
  if (!breakEven) return false;

  return spend / conversions < breakEven;
}
