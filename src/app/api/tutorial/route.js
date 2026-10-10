/**
 * GET  /api/tutorial — the welcome tutorial's progress, plus the live signals it
 *                      cannot know on its own.
 * POST /api/tutorial — record the intro choice, a task started, a topic
 *                      introduced, a panel visited, the chat it lives in, the
 *                      checklist hidden, or the end.
 *
 * ⚠️ There is exactly one progress tracker for this. Two trackers reading two
 * subsets of one jsonb column is how "you have connected Meta" and "connect
 * Meta" end up on screen at the same time.
 *
 * ⚠️ Whether a task is DONE is never stored. It is read off the work itself
 * (readTutorialEvidence) every time, so it cannot be ticked by a click and cannot
 * disagree with what is in the account. What is stored is what only the owner's
 * choices can say: tutorial or skip, which task they started, what was shown.
 *
 * ⚠️ `active` is false for every pre-existing account and that is the point. The
 * `tutorial` object only exists on accounts enrolled by enrollTutorial, which
 * runs at the moment onboarding completes. No object means no gate, so the lock
 * can never close over an account that was already using the product.
 */

import { NextResponse, after } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  INTRO_KEYS, TASK_IDS, VISIT_KEYS, canResume, isGated, normalizeProgress,
} from "@/lib/tutorial/tutorialSteps";
import { readTutorialEvidence } from "@/lib/tutorial/readTutorialEvidence";
import { resolveBusinessType } from "@/lib/ads/business/businessType";
import { tutorialEvents } from "@/lib/tutorial/tutorialEvents";
import { firstNameOf } from "@/lib/tutorial/firstName";
import { logEvent } from "@/lib/utils/eventLog";

// The three activation tasks that outlive the tutorial itself. Shared with the
// server-side writer so this allowlist and that one cannot drift apart.
import { TASK_KEYS } from "@/lib/tutorial/taskSignals";

const EMPTY = { active: false, progress: null, signals: {}, tasks: {} };

/**
 * ⚠️ The only `done` key a client may still write. The product pull stamps it
 * with the server's clock so serverProductScanFailure can compare like with like.
 */
const DONE_KEYS = [
  "site_scan", "analysis_run",
  // A task's follow-up message was posted. Its own marker, so a reload never posts
  // it twice (the full and short versions have different ids, so the choice
  // route's dedupe cannot catch that).
  "ad_said", "analysis_said", "campaign_said",
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Campaign statuses that never ran on Meta, so there is nothing to analyze. */
const NEVER_RAN = ["planning", "draft"];

export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error || !user) return NextResponse.json(EMPTY);

  const { data: profile } = await supabase
    .from("user_profiles")
    /**
     * ⚠️ `f_name` is for the greeting and nothing else. It is frequently null
     * (email signups never supply one), so every reader falls back rather than
     * printing a gap after "Hi".
     */
    .select("onboarding_completed, getting_started, f_name")
    .eq("user_id", user.id)
    .single();

  const gs = profile?.getting_started || {};
  const progress = normalizeProgress(gs.tutorial);

  // No enrolment, no gate, and no reason to run the queries below.
  if (!progress) return NextResponse.json(EMPTY);

  const [integrations, products, audits, plans, business, evidence, metaCampaigns] = await Promise.allSettled([
    supabase.from("user_integrations").select("platform, ad_account_id, metadata").eq("user_id", user.id).eq("is_active", true),
    supabase.from("products").select("id").eq("user_id", user.id).limit(1),
    // created_at too: "did the read I just started finish" drives a progress row.
    supabase.from("landing_page_audits").select("id, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1),
    supabase.from("campaign_plans").select("id").eq("user_id", user.id).limit(1),
    supabase.from("business_profiles").select("source_url, business_name, industry, business_description").eq("user_id", user.id).single(),
    readTutorialEvidence(supabase, user.id, progress.started_at),
    // What the analysis task can offer: campaigns that actually ran on Meta,
    // paused or finished included. A draft has nothing to read.
    supabase
      .from("campaigns")
      .select("id, name, status, meta_campaign_id")
      .eq("user_id", user.id)
      .not("meta_campaign_id", "is", null)
      .not("status", "in", `(${NEVER_RAN.join(",")})`)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const value = (r) => (r.status === "fulfilled" ? r.value.data : null);

  /**
   * ⚠️ A Meta row is not a Meta connection. Granting OAuth with no ad accounts
   * still inserts a row (ad_account_id null, setup_required true), and counting
   * it would send someone into an analysis Blot cannot read.
   */
  const metaRows = (value(integrations) || []).filter((i) => i.platform === "meta");
  const metaConnected = metaRows.some((i) => i.ad_account_id && !i.metadata?.setup_required);

  return NextResponse.json({
    active: isGated(progress),
    progress,
    signals: {
      metaConnected,
      // Granted Meta but no spendable ad account: a dead end that never errors.
      metaNoAdAccount: !metaConnected && metaRows.length > 0,
      hasProducts: (value(products) || []).length > 0,
      hasFullAudit: (value(audits) || []).length > 0,
      auditId: (value(audits) || [])[0]?.id || null,
      latestAuditAt: (value(audits) || [])[0]?.created_at || null,
      hasCampaigns: (value(plans) || []).length > 0,
      siteUrl: value(business)?.source_url || null,
      businessName: value(business)?.business_name || null,
      // What the ad task says when there is no product: a service adds its offer.
      businessType: resolveBusinessType({
        industry: value(business)?.industry,
        description: value(business)?.business_description,
      }),
      firstName: firstNameOf(user, profile),
      // Not through `value()`: this settled promise resolves to the URL itself.
      onboardingCompleted: Boolean(profile?.onboarding_completed),
      metaCampaigns: (value(metaCampaigns) || []).map((c) => ({
        id: c.id, name: c.name, metaId: c.meta_campaign_id, live: c.status === "live", ended: c.status === "completed",
      })),
      ...(evidence.status === "fulfilled" ? evidence.value : {}),
    },
    tasks: {
      ad_copied: Boolean(gs.ad_copied),
      first_campaign_created: Boolean(gs.first_campaign_created) || (value(plans) || []).length > 0,
      campaign_analyzed: Boolean(gs.campaign_analyzed),
    },
  });
}

export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  const gs = profile?.getting_started || {};
  const next = { ...gs };

  // Activation signals are written even with no tutorial on the account.
  if (typeof body.task === "string" && TASK_KEYS.has(body.task)) next[body.task] = true;

  const current = normalizeProgress(gs.tutorial);
  if (current) {
    const now = new Date().toISOString();
    const t = {
      ...current,
      tasks_started: { ...current.tasks_started },
      introduced: { ...current.introduced },
      visited: { ...current.visited },
      done: { ...current.done },
    };

    // The intro's choice. Skipping is allowed from the tutorial at any time, and
    // a skip can be resumed (canResume; the client reads the evidence, this
    // only refuses a finished or legacy account). Nothing goes back to the intro.
    const resuming = body.mode === "tutorial" && canResume(t);
    if ((body.mode === "tutorial" && !t.mode) || resuming || body.mode === "skipped") {
      t.mode = body.mode;
      t.mode_at = now;
    }
    if (TASK_IDS.includes(body.start_task) && !t.tasks_started[body.start_task]) {
      t.tasks_started[body.start_task] = now;
    }
    // The task's own chat, opened by the browser at the pick (see /api/tutorial/task-chat).
    // First one wins: a task keeps the chat it started in.
    const chat = body.task_chat;
    if (TASK_IDS.includes(chat?.task) && UUID.test(chat?.id || "") && !t.task_conversations?.[chat.task]) {
      t.task_conversations = { ...t.task_conversations, [chat.task]: chat.id };
    }
    if (TASK_IDS.includes(body.skip_task)) t.tasks_skipped = { ...t.tasks_skipped, [body.skip_task]: now };
    // When a task's result was first seen, for measurement only. Done-ness is
    // still read off the work itself (readTutorialEvidence), never off this.
    if (TASK_IDS.includes(body.task_finished) && !t.tasks_finished_at?.[body.task_finished]) {
      t.tasks_finished_at = { ...(t.tasks_finished_at || {}), [body.task_finished]: now };
    }
    // The campaign the analysis task is reading, so a reload knows it is running.
    const pick = body.analysis_campaign;
    if (pick && typeof pick.id === "string" && typeof pick.metaId === "string") {
      t.analysis_campaign = {
        id: pick.id.slice(0, 64),
        metaId: pick.metaId.slice(0, 64),
        name: String(pick.name || "").slice(0, 120),
        live: pick.live === true,
        at: now,
      };
    }
    if (INTRO_KEYS.includes(body.introduced) && !t.introduced[body.introduced]) t.introduced[body.introduced] = now;
    if (VISIT_KEYS.includes(body.visited) && !t.visited[body.visited]) t.visited[body.visited] = now;
    if (body.dismiss_checklist === true && !t.checklist_dismissed_at) t.checklist_dismissed_at = now;
    // A server timestamp, so the product pull's outcome compares like with like.
    if (DONE_KEYS.includes(body.done)) t.done[body.done] = now;
    if (typeof body.conversation_id === "string") t.conversation_id = body.conversation_id;
    // One-way. Re-sending must not move the date.
    if (body.complete === true && !t.completed_at) t.completed_at = now;

    next.tutorial = t;
    // One event_logs row per change, written after the response so the owner's
    // click never waits on it. See tutorialEvents.
    const events = tutorialEvents(current, t);
    if (events.length) {
      after(() => Promise.all(events.map((e) => logEvent({ level: "info", source: "tutorial", userId: user.id, ...e }))));
    }
  }

  const { error: writeError } = await supabase
    .from("user_profiles")
    .update({ getting_started: next })
    .eq("user_id", user.id);

  if (writeError) return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  return NextResponse.json({ success: true });
}
