import { createClient } from "@/services/database/server";
import { NextResponse } from "next/server";

/**
 * Dev-only reset for the Getting Started checklist, behind the "Reset welcome"
 * button. Clears all flags except `campaign_analyzed`. Meta connection is
 * derived from the integrations table, so it can't be cleared here — and per
 * spec, shouldn't be when Meta is already connected.
 *
 * `first_campaign_created` is forced to false explicitly; the GET handler
 * honors that override even when campaign_plans exist.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  const prev = profile?.getting_started || {};
  const merged = {
    ...prev,
    brand_kit_reviewed: false,
    assets_uploaded: false,
    products_reviewed: false,
    website_analyzed: false,
    plans_viewed: false,
    ads_viewed: false,
    research_viewed: false,
    first_campaign_created: false,
    // Re-open the checklist if it had been completed/dismissed.
    dismissed: false,
    completed_at: null,
  };

  const { error } = await supabase
    .from("user_profiles")
    .update({ getting_started: merged })
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: "Failed to reset" }, { status: 500 });
  return NextResponse.json({ success: true });
}
