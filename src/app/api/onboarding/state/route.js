import { createClient } from "@/services/database/server";
import { NextResponse } from "next/server";
import { surveyColumns } from "@/lib/onboarding/surveyColumns";
import { nameColumns } from "@/lib/onboarding/personName";
import { recordSurveyResponse } from "@/lib/onboarding/surveyResponse";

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
    .update({
      onboarding_state,
      updated_at: new Date().toISOString(),
      ...surveyColumns(onboarding_state.survey),
      // f_name / l_name / full_name, mirrored off the same blob for the same
      // reason: the columns outlive a state rewrite and are easy to join on.
      ...nameColumns(onboarding_state.name),
    })
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: "Failed to update state" }, { status: 500 });
  }

  // Third copy of the survey answers, on a table with no FK to the user, so
  // they survive the account being deleted. Awaited, not fired and forgotten —
  // the function can be frozen the moment we respond.
  await recordSurveyResponse(user, onboarding_state.survey);

  // Save websiteUrl directly to business_profiles.source_url
  // so the URL is in the DB independent of the Firecrawl import
  if (onboarding_state.websiteUrl) {
    await syncSourceUrl(supabase, user.id, onboarding_state.websiteUrl);
  }

  return NextResponse.json({ success: true });
}

/** Upsert user-entered URL into business_profiles.source_url */
async function syncSourceUrl(supabase, userId, url) {
  try {
    const { data: bp } = await supabase
      .from("business_profiles")
      .select("id, source_url")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();

    if (bp) {
      if (bp.source_url !== url) {
        await supabase.from("business_profiles").update({ source_url: url }).eq("id", bp.id);
      }
    } else {
      const { error: insertErr } = await supabase
        .from("business_profiles")
        .insert({ user_id: userId, source_url: url });
      // Ignore unique constraint — brand import may have created the row concurrently
      if (insertErr && insertErr.code !== "23505") {
        console.error("[onboarding/state] sync source_url error:", insertErr.message);
      }
    }
  } catch (e) {
    // Non-critical — don't fail the state save
    console.error("[onboarding/state] syncSourceUrl error:", e.message);
  }
}
