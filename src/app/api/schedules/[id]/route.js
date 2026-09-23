/**
 * PATCH  /api/schedules/[id] — rename, retime, pause, or turn back on.
 * DELETE /api/schedules/[id] — remove it.
 *
 * ⚠️ ANY CHANGE TO THE TIMING RECOMPUTES `next_run_at`, and so does turning a
 * schedule back on. Leaving the old instant behind is how a schedule someone paused
 * in March fires the moment they reactivate it in June, reporting on a morning that
 * is long gone. Pausing clears it for the same reason.
 *
 * RLS scopes every write to the owner; the explicit user_id match is the second lock,
 * so a policy change can't quietly widen this route.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { validateScheduleInput } from "@/lib/scheduler/scheduleInput";
import { nextRunAt } from "@/lib/scheduler/nextRunAt";
import { findWatchableCampaign } from "@/lib/scheduler/watchableCampaign";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

const TIMING_FIELDS = ["cadence", "weekday", "day_of_month", "hour", "minute", "timezone"];

export async function PATCH(request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const { data: current } = await supabase
    .from("campaign_schedules")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!current) return NextResponse.json({ error: "Schedule not found" }, { status: 404 });

  const check = validateScheduleInput(body, { partial: true });
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  // ⚠️ A CHANGED CAMPAIGN IS RE-CHECKED, EXACTLY AS ON CREATE. Without this, PATCH
  // would accept any campaign UUID — including one belonging to another account —
  // and the sweep would analyse it and deliver the read to whoever owns the schedule.
  // The `user_id` match is the tenancy boundary, and the rest is the same rule create
  // applies, so an agent cannot be edited into watching something create refused.
  let movedToNotLive = false;
  if (check.value.campaign_entity_id && check.value.campaign_entity_id !== current.campaign_entity_id) {
    const watchable = await findWatchableCampaign(supabase, user.id, check.value.campaign_entity_id);
    if (!watchable.ok) return NextResponse.json({ error: watchable.error }, { status: watchable.status });
    movedToNotLive = !watchable.live;
  }

  const patch = { ...check.value, updated_at: new Date().toISOString() };

  // Turning it back on is the owner's own act, so it clears whatever Blot paused it
  // for — the reason line would otherwise linger on a schedule that is running fine.
  const reactivating = body.is_active === true && !current.is_active;
  if (typeof body.is_active === "boolean") {
    patch.is_active = body.is_active;
    if (body.is_active) patch.paused_reason = null;
  }

  const timingChanged = TIMING_FIELDS.some((f) => f in check.value);
  const active = patch.is_active ?? current.is_active;

  if (!active) {
    patch.next_run_at = null;
  } else if (timingChanged || reactivating) {
    const merged = { ...current, ...check.value };
    const next = nextRunAt({
      cadence: merged.cadence,
      weekday: merged.weekday,
      dayOfMonth: merged.day_of_month,
      hour: merged.hour,
      minute: merged.minute,
      timezone: merged.timezone,
    });
    if (!next) return NextResponse.json({ error: "Couldn't work out when that would run." }, { status: 400 });
    patch.next_run_at = next.toISOString();
  }

  /**
   * ⚠️ MOVING AN AGENT ONTO A CAMPAIGN THAT IS NOT LIVE YET PARKS IT, AND THIS WINS OVER
   * EVERYTHING ABOVE. An agent left armed on a draft would wake each morning, find nothing on
   * Meta to read, and switch itself off — one wasted run and one needless notification. Parking
   * it here with the marker means go-live starts it instead, exactly as if it had been created
   * on that campaign. It runs last because it must also override an `is_active: true` sent in
   * the same request: the owner can ask for an agent to be on, but not for a campaign that has
   * not launched to be readable.
   */
  if (movedToNotLive) {
    patch.is_active = false;
    patch.paused_reason = AUTO_PAUSED_REASON;
    patch.next_run_at = null;
  }

  const { data, error } = await supabase
    .from("campaign_schedules")
    .update(patch)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*, campaigns!campaign_entity_id (id, name, status)")
    .single();

  if (error) {
    console.error("[schedules] update failed:", error.message);
    return NextResponse.json({ error: "Couldn't save that change" }, { status: 500 });
  }

  return NextResponse.json({ schedule: data });
}

export async function DELETE(request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { error } = await supabase
    .from("campaign_schedules")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    console.error("[schedules] delete failed:", error.message);
    return NextResponse.json({ error: "Couldn't delete that schedule" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
