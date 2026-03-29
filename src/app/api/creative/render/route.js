import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { renderCreativeBatch } from "@/services/creative/renderCreativeBatch";

export const maxDuration = 300;

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { experimentId } = body;

    if (!experimentId) {
      return NextResponse.json({ error: "experimentId is required" }, { status: 400 });
    }

    const result = await renderCreativeBatch({
      supabase,
      userId: user.id,
      experimentId,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("[creative/render]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
