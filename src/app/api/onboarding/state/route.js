import { createClient } from "@/services/database/server";
import { NextResponse } from "next/server";

export async function POST(request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { onboarding_state } = body;

  if (!onboarding_state || typeof onboarding_state !== "object") {
    return NextResponse.json({ error: "Invalid state" }, { status: 400 });
  }

  const { error } = await supabase
    .from("user_profiles")
    .update({ onboarding_state, updated_at: new Date().toISOString() })
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: "Failed to update state" }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
