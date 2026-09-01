import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { renderCreativeBatch } from "@/services/creative/renderCreativeBatch";

export const maxDuration = 300;

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ⚠️ NOTHING IN THE CLIENT CALLS THIS ROUTE — grep finds only the `renderCreative`
    // LIBRARY function, never the path. It is gated rather than deleted because
    // removing a route is the owner's call, but an unreferenced endpoint that
    // spends Fal money with no gate is a liability either way. Delete it or wire
    // it; do not leave it in this state.
    const gate = await spendGate(user, supabase);
    if (gate) return gate;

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
