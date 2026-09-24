/**
 * GET  /api/schedules — the owner's scheduled reports, newest first.
 * POST /api/schedules — create one.
 *
 * ⚠️ `next_run_at` IS SERVER-DERIVED, NEVER ACCEPTED FROM THE CLIENT. It is the only
 * field the sweeper reads, so a client that could set it could make a schedule fire
 * whenever it liked, as often as it liked, at the owner's expense. `is_active` and
 * `paused_reason` are server-decided here for the same reason: they follow from whether the
 * campaign is live, which the client does not get a vote on.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { validateScheduleInput } from "@/lib/scheduler/scheduleInput";
import { nextRunAt } from "@/lib/scheduler/nextRunAt";
import { findWatchableCampaign } from "@/lib/scheduler/watchableCampaign";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("campaign_schedules")
    .select("*, campaigns!campaign_entity_id (id, name, status)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[schedules] list failed:", error.message);
    return NextResponse.json({ error: "Couldn't load your schedules" }, { status: 500 });
  }

  return NextResponse.json({ schedules: data || [] });
}

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const check = validateScheduleInput(body);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  // The campaign has to be the owner's and not already finished. Checked server-side
  // because the picker's filter is a convenience, not a rule.
  const watchable = await findWatchableCampaign(supabase, user.id, check.value.campaign_entity_id);
  if (!watchable.ok) return NextResponse.json({ error: watchable.error }, { status: watchable.status });

  /**
   * ⚠️ ONE AGENT PER CAMPAIGN, AND THIS ROUTE IS WHERE IT HAS TO BE SAID. `createDefaultAgent`
   * has always checked, but this one never did, so the only thing preventing a second agent was
   * a UI that happens to find the first and edit it instead — and Settings' campaign picker
   * walks straight past that. Two agents on one campaign means two reports and two charges
   * every morning, and nothing downstream would ever notice: the sweep claims both, each takes
   * its own read, and each sends its own email.
   */
  const { data: existing } = await supabase
    .from("campaign_schedules")
    .select("id")
    .eq("user_id", user.id)
    .eq("campaign_entity_id", check.value.campaign_entity_id)
    .limit(1);
  if (existing?.length) {
    return NextResponse.json(
      { error: "This campaign already has an agent. Open that one to change it." },
      { status: 409 },
    );
  }

  /**
   * ⚠️ A CAMPAIGN THAT IS NOT LIVE YET GETS A PAUSED AGENT, NOT A REFUSAL. This route used to
   * reject anything but a live campaign, which made it useless for the case the product now
   * creates most often: an agent for a campaign still being built. The row it writes here is
   * deliberately IDENTICAL to the one `createDefaultAgent` writes at plan build — off, no next
   * run, marked `campaign_not_live` — so both paths produce the same thing and go-live starts
   * either of them through the same `resumeAutoPaused`.
   *
   * ⚠️ `next_run_at` STAYS NULL WHILE PAUSED. It is the only column the sweep queries, so an
   * instant on a paused agent is a report fired at a campaign that has never launched.
   */
  const next = watchable.live
    ? nextRunAt({
      cadence: check.value.cadence,
      weekday: check.value.weekday,
      dayOfMonth: check.value.day_of_month,
      hour: check.value.hour,
      minute: check.value.minute,
      timezone: check.value.timezone,
    })
    : null;
  if (watchable.live && !next) {
    return NextResponse.json({ error: "Couldn't work out when that would run." }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("campaign_schedules")
    .insert({
      ...check.value,
      user_id: user.id,
      is_active: watchable.live,
      paused_reason: watchable.live ? null : AUTO_PAUSED_REASON,
      next_run_at: next ? next.toISOString() : null,
    })
    .select("*, campaigns!campaign_entity_id (id, name, status)")
    .single();

  if (error) {
    console.error("[schedules] create failed:", error.message);
    return NextResponse.json({ error: "Couldn't save that schedule" }, { status: 500 });
  }

  return NextResponse.json({ schedule: data }, { status: 201 });
}
