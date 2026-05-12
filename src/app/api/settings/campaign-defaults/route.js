import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const VALID_SECTIONS = ["geo", "pixel", "audience"];

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: bp } = await supabase
    .from("business_profiles")
    .select("campaign_defaults")
    .eq("user_id", user.id)
    .maybeSingle();

  const defaults = (bp?.campaign_defaults && typeof bp.campaign_defaults === "object")
    ? bp.campaign_defaults : {};

  return NextResponse.json({ defaults });
}

export async function PATCH(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { section, value } = await request.json();

  if (!VALID_SECTIONS.includes(section)) {
    return NextResponse.json({ error: "Invalid section" }, { status: 400 });
  }
  if (value != null && (typeof value !== "object" || Array.isArray(value))) {
    return NextResponse.json({ error: "value must be an object or null" }, { status: 400 });
  }

  const { data: bp, error: readErr } = await supabase
    .from("business_profiles")
    .select("campaign_defaults")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readErr) {
    return NextResponse.json({ error: "Could not read profile" }, { status: 500 });
  }

  const existing = (bp?.campaign_defaults && typeof bp.campaign_defaults === "object")
    ? bp.campaign_defaults : {};

  let next;
  if (value === null) {
    const { [section]: _, ...rest } = existing;
    next = rest;
  } else {
    next = { ...existing, [section]: value };
  }

  const { error: writeErr } = await supabase
    .from("business_profiles")
    .update({ campaign_defaults: next })
    .eq("user_id", user.id);
  if (writeErr) {
    return NextResponse.json({ error: "Could not save default" }, { status: 500 });
  }

  return NextResponse.json({ defaults: next });
}
