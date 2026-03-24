import { createClient } from "@/services/database/server";
import { NextResponse } from "next/server";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("user_profiles")
    .select("onboarding_completed, onboarding_state")
    .eq("user_id", user.id)
    .single();

  if (error && error.code !== "PGRST116") {
    return NextResponse.json({ error: "Failed to fetch status" }, { status: 500 });
  }

  return NextResponse.json({
    onboarding_completed: data?.onboarding_completed ?? false,
    onboarding_state: data?.onboarding_state ?? null,
  });
}
