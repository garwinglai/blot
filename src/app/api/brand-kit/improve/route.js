/**
 * POST → Blot's rewrite of one Brand Kit field into what its strategy and ad steps need. A
 * suggestion only: the drawer shows it in the box, the owner saves it or undoes it.
 *
 *   { field: "business_description" | "target_audience", text } → { text, note? }
 *   { field: "off_limits", topic, reason? }                       → { topic, reason, note? }
 *
 * Business Context facts have their own route (facts/improve), since each kind has its own rules.
 */
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { meterForLLM } from "@/lib/billing/credits";
import { improveProfileField, PROFILE_FIELDS } from "@/lib/ai/agents/brand/improveProfileField";
import { improveOffLimits } from "@/lib/ai/agents/brand/improveOffLimits";
import { loadBusinessFacts } from "@/services/brand/businessFacts";

const FAILED = "Blot could not improve this one. Try again.";
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(request) {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const isRule = body.field === "off_limits";
  const text = isRule ? str(body.topic, 200) : str(body.text, 1200);
  if ((!isRule && !PROFILE_FIELDS.includes(body.field)) || text.length < 4) {
    return NextResponse.json({ error: "Write a little more first" }, { status: 400 });
  }

  const { data: business } = await supabase.from("business_profiles")
    .select("id, business_name, industry, business_description").eq("user_id", user.id).maybeSingle();
  const meter = meterForLLM({ userId: user.id, supabase }, "brand");
  try {
    const out = isRule
      ? await improveOffLimits({ topic: text, reason: str(body.reason, 300), business, meter })
      : await improveProfileField({
        field: body.field, text, business, meter,
        facts: await loadBusinessFacts(supabase, { businessId: business?.id }),
      });
    if (!out) return NextResponse.json({ error: FAILED }, { status: 502 });
    return NextResponse.json(out);
  } catch (e) {
    console.warn("[brand-kit/improve] failed:", e.message);
    return NextResponse.json({ error: FAILED }, { status: 502 });
  }
}
