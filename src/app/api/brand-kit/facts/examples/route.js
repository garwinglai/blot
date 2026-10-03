/**
 * GET ?kind=proof → two example facts for that Business Context section, written for the
 * owner's own business. Shown in the add drawer as a hint, never saved.
 */
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { meterForLLM } from "@/lib/billing/credits";
import { suggestFactExamples } from "@/lib/ai/agents/brand/suggestFactExamples";
import { FACT_KINDS } from "@/lib/brand/lockedFields";

export async function GET(request) {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const kind = new URL(request.url).searchParams.get("kind");
  if (!FACT_KINDS.includes(kind)) return NextResponse.json({ error: "Unknown section" }, { status: 400 });

  const { data: business } = await supabase.from("business_profiles")
    .select("business_name, industry, business_description").eq("user_id", user.id).maybeSingle();
  try {
    const examples = await suggestFactExamples({ kind, business, meter: meterForLLM({ userId: user.id, supabase }, "brand") });
    if (!examples.length) return NextResponse.json({ error: "No examples came back" }, { status: 502 });
    return NextResponse.json({ examples });
  } catch (e) {
    // ⚠️ AN ERROR STATUS, NEVER AN EMPTY 200. The drawer keeps a good answer for the session, so
    // a failure sent as success was remembered as "no examples" until a reload.
    console.warn("[facts/examples] failed:", e.message);
    return NextResponse.json({ error: "Examples are unavailable right now" }, { status: 502 });
  }
}
