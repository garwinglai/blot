import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const DEFAULT_PREFS = {
  account_issues: true,
  ad_rejections: true,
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
    preferences: bp?.email_preferences || DEFAULT_PREFS,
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

  const current = bp?.email_preferences || { ...DEFAULT_PREFS };
  current[category] = enabled;

  await supabase
    .from("business_profiles")
    .update({ email_preferences: current })
    .eq("user_id", user.id);

  return NextResponse.json({ preferences: current });
}
