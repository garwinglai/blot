/**
 * POST { kind, text } → { text, note? }: Blot's rewrite of one Business Context fact into better
 * material for the ad step. A suggestion only: the drawer shows it in the box, the owner saves it
 * or undoes it.
 */
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { meterForLLM } from "@/lib/billing/credits";
import { improveFact } from "@/lib/ai/agents/brand/improveFact";
import { FACT_KINDS } from "@/lib/brand/lockedFields";

export async function POST(request) {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { kind, text } = await request.json().catch(() => ({}));
  const clean = typeof text === "string" ? text.trim().slice(0, 400) : "";
  if (!FACT_KINDS.includes(kind) || clean.length < 12) {
    return NextResponse.json({ error: "Write a little more first" }, { status: 400 });
  }

  const { data: business } = await supabase.from("business_profiles")
    .select("business_name, industry, business_description").eq("user_id", user.id).maybeSingle();
  try {
    const out = await improveFact({ kind, text: clean, business, meter: meterForLLM({ userId: user.id, supabase }, "brand") });
    if (!out?.text) return NextResponse.json({ error: "Blot could not improve this one. Try again." }, { status: 502 });
    return NextResponse.json(out);
  } catch (e) {
    console.warn("[facts/improve] failed:", e.message);
    return NextResponse.json({ error: "Blot could not improve this one. Try again." }, { status: 502 });
  }
}
