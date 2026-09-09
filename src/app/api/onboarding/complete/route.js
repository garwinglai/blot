import { createClient } from "@/services/database/server";
import { NextResponse } from "next/server";
import { enrollInTutorial } from "@/lib/tutorial/enrollTutorial";

export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { error } = await supabase
    .from("user_profiles")
    .update({
      onboarding_completed: true,
      onboarding_completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: "Failed to complete onboarding" }, { status: 500 });
  }

  /**
   * ⚠️ THE SECOND AND LAST PLACE THE WELCOME TUTORIAL IS ENROLLED. The other is
   * claimLead, for the /start path that is everyone today; this covers the
   * /signup fallback, which is the only other way onboarding finishes. Both sit
   * on the write that flips `onboarding_completed`, which is what makes existing
   * accounts structurally ineligible rather than merely excluded by a date. See
   * lib/tutorial/enrollTutorial.
   *
   * Not awaited into the response's success: a tutorial nobody got is a worse
   * first day, but an onboarding that reports failure after it succeeded is a
   * lost customer. enrollInTutorial swallows its own errors for the same reason.
   */
  await enrollInTutorial(supabase, user.id);

  return NextResponse.json({ success: true });
}
