/**
 * GET  /api/schedules — the owner's scheduled reports, newest first.
 * POST /api/schedules — create one.
 *
 * ⚠️ `next_run_at` IS SERVER-DERIVED, NEVER ACCEPTED FROM THE CLIENT. It is the only
 * field the sweeper reads, so a client that could set it could make a schedule fire
 * whenever it liked, as often as it liked, at the owner's expense.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { validateScheduleInput } from "@/lib/scheduler/scheduleInput";
import { nextRunAt } from "@/lib/scheduler/nextRunAt";
import { findWatchableCampaign } from "@/lib/scheduler/watchableCampaign";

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

  // The campaign has to be the owner's, and it has to be live. Checked server-side
  // because the picker's "live only" filter is a convenience, not a rule.
  const watchable = await findWatchableCampaign(supabase, user.id, check.value.campaign_entity_id);
  if (!watchable.ok) return NextResponse.json({ error: watchable.error }, { status: watchable.status });

  const next = nextRunAt({
    cadence: check.value.cadence,
    weekday: check.value.weekday,
    dayOfMonth: check.value.day_of_month,
    hour: check.value.hour,
    minute: check.value.minute,
    timezone: check.value.timezone,
  });
  if (!next) return NextResponse.json({ error: "Couldn't work out when that would run." }, { status: 400 });

  const { data, error } = await supabase
    .from("campaign_schedules")
    .insert({ ...check.value, user_id: user.id, next_run_at: next.toISOString() })
    .select("*, campaigns!campaign_entity_id (id, name, status)")
    .single();

  if (error) {
    console.error("[schedules] create failed:", error.message);
    return NextResponse.json({ error: "Couldn't save that schedule" }, { status: 500 });
  }

  return NextResponse.json({ schedule: data }, { status: 201 });
}
