import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const DEFAULT_PREFS = {
  account_issues: true,
  ad_rejections: true,
  ads_approved: true,
  performance_alerts: true,
  action_recommendations: true,
};

const VALID_CATEGORIES = Object.keys(DEFAULT_PREFS);

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: bp } = await supabase
    .from("business_profiles")
    .select("email_preferences")
    .eq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json({
    // Defaults under the saved row, so a category added later (ads_approved) shows
    // on for owners who saved settings before it existed, matching what is sent.
    preferences: { ...DEFAULT_PREFS, ...(bp?.email_preferences || {}) },
  });
}

export async function PATCH(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { category, enabled } = await request.json();

  if (!VALID_CATEGORIES.includes(category) || typeof enabled !== "boolean") {
    return NextResponse.json({ error: "Invalid category or value" }, { status: 400 });
  }

  const { data: bp } = await supabase
    .from("business_profiles")
    .select("email_preferences")
    .eq("user_id", user.id)
    .maybeSingle();

  const current = { ...DEFAULT_PREFS, ...(bp?.email_preferences || {}) };
  current[category] = enabled;

  await supabase
    .from("business_profiles")
    .update({ email_preferences: current })
    .eq("user_id", user.id);

  return NextResponse.json({ preferences: current });
}
